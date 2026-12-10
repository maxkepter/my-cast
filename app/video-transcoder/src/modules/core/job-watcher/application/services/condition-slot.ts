import {
  JobAbortInfo,
  JobWatchCondition,
} from '../../contracts/job-watcher.contract';
import { JobAbortCategory } from '../../domain/enums/job-abort-category.enum';

export class ConditionSlot {
  readonly condition: JobWatchCondition;
  lastCheckedAt: number;
  lastSeenProgress: number;
  inFlight = false;

  private activeCheckController: AbortController | null = null;
  private activeTimeoutId: ReturnType<typeof setTimeout> | null = null;

  constructor(condition: JobWatchCondition, initialTimestamp: number) {
    this.condition = condition;
    this.lastCheckedAt = initialTimestamp;
    this.lastSeenProgress = initialTimestamp;
  }

  shouldRun(now: number): boolean {
    return (
      !this.inFlight && now - this.lastCheckedAt >= this.condition.intervalMs
    );
  }

  async execute(
    now: number,
    startedAt: number,
    currentLastProgressAt: number,
    isPaused: boolean,
    isSessionOpen: () => boolean,
    onFailure: (draft: Omit<JobAbortInfo, 'abortedAt'>) => void,
  ): Promise<void> {
    const hasProgressSinceLastCheck =
      currentLastProgressAt > this.lastSeenProgress;

    this.inFlight = true;
    this.lastCheckedAt = now;
    this.lastSeenProgress = currentLastProgressAt;

    const checkController = new AbortController();
    this.activeCheckController = checkController;
    let timedOut = false;

    this.activeTimeoutId = setTimeout(() => {
      timedOut = true;
      this.activeTimeoutId = null;
      checkController.abort('CONDITION_TIMEOUT');

      if (isSessionOpen()) {
        onFailure({
          category: JobAbortCategory.CONDITION_TIMEOUT,
          conditionId: this.condition.id,
          detail: `Condition "${this.condition.id}" timed out after ${this.condition.timeoutMs}ms`,
        });
      }
    }, this.condition.timeoutMs);

    try {
      const outcome = await Promise.resolve(
        this.condition.check(
          {
            elapsedMs: Math.max(0, now - startedAt),
            isPaused,
            hasProgressSinceLastCheck,
          },
          checkController.signal,
        ),
      );

      this.clearTimeoutTimer();

      if (timedOut || !isSessionOpen()) {
        return;
      }

      if (outcome === false) {
        onFailure({
          category: JobAbortCategory.CONDITION_FAILED,
          conditionId: this.condition.id,
        });
      } else if (
        typeof outcome === 'object' &&
        outcome !== null &&
        outcome.ok === false
      ) {
        onFailure({
          category: JobAbortCategory.CONDITION_FAILED,
          conditionId: this.condition.id,
          code: outcome.code,
          detail: outcome.detail,
        });
      }
    } catch (error) {
      this.clearTimeoutTimer();

      if (timedOut || !isSessionOpen()) {
        return;
      }

      onFailure({
        category: JobAbortCategory.CONDITION_FAILED,
        conditionId: this.condition.id,
        detail: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.clearTimeoutTimer();
      if (this.activeCheckController === checkController) {
        this.activeCheckController = null;
      }
      this.inFlight = false;
    }
  }

  cancelInFlight(): void {
    this.clearTimeoutTimer();
    if (this.activeCheckController !== null) {
      this.activeCheckController.abort('SESSION_CLOSED');
      this.activeCheckController = null;
    }
    this.inFlight = false;
  }

  private clearTimeoutTimer(): void {
    if (this.activeTimeoutId !== null) {
      clearTimeout(this.activeTimeoutId);
      this.activeTimeoutId = null;
    }
  }
}

import {
  ChildJobWatcher,
  ChildWatcherOptions,
  JobAbortInfo,
  JobProgressHooks,
  PauseStallOptions,
} from '../../contracts/job-watcher.contract';
import { JobAbortCategory } from '../../domain/enums/job-abort-category.enum';
import { SettlementState } from '../../domain/enums/settlement-state.enum';
import { JobWatcherConfigurationException } from '../../domain/exceptions/job-watcher.exception';
import { createFrozenAbortInfo } from '../../domain/value-objects/job-abort-info.vo';

export type ChildTickVerdict =
  | { readonly kind: 'OK' }
  | {
      readonly kind: 'EXCEEDED_ISOLATED' | 'EXCEEDED_PROPAGATE';
      readonly category:
        | JobAbortCategory.CHILD_BUDGET_EXCEEDED
        | JobAbortCategory.CHILD_STALL_TIMEOUT;
    };

export interface ChildParentBridge {
  onChildProgress(detail?: string): void;
  onChildClosed(child: ChildJobWatcherSession): void;
  reconcileTickInterval(candidateMs: number): void;
}

export class ChildJobWatcherSession implements ChildJobWatcher {
  readonly id: string;
  readonly isolateFailure: boolean;
  readonly stallTimeoutMs: number | undefined;
  readonly budgetMs: number | undefined;
  readonly hooks: JobProgressHooks;

  private readonly abortController = new AbortController();
  private currentSettlement: SettlementState = SettlementState.OPEN;
  private frozenAbortInfo: JobAbortInfo | null = null;
  private readonly startedAt: number;
  private lastProgressAt: number;
  private paused = false;
  private pausedUntil: number | null = null;
  private readonly defaultAutoResumeMs: number | undefined;
  private readonly clock: () => number;
  private readonly parent: ChildParentBridge;

  constructor(
    options: ChildWatcherOptions,
    clock: () => number,
    parent: ChildParentBridge,
  ) {
    this.id = options.id;
    this.isolateFailure = options.isolateFailure ?? false;
    this.stallTimeoutMs = options.stallTimeoutMs;
    this.budgetMs = options.budgetMs;
    this.defaultAutoResumeMs = options.autoResumeMs;
    this.clock = clock;
    this.parent = parent;
    this.startedAt = clock();
    this.lastProgressAt = this.startedAt;
    this.hooks = Object.freeze({
      signal: this.abortController.signal,
      onProgress: (detail?: string) => this.reportProgress(detail),
    });
  }

  static createPreAborted(
    id: string,
    parentAbortInfo: JobAbortInfo,
    clock: () => number,
  ): ChildJobWatcherSession {
    const noopParent: ChildParentBridge = {
      onChildProgress: () => undefined,
      onChildClosed: () => undefined,
      reconcileTickInterval: () => undefined,
    };
    const child = new ChildJobWatcherSession({ id }, clock, noopParent);
    child.atomicChildAbort({
      category: JobAbortCategory.PARENT_ABORTED,
      childId: id,
      code: parentAbortInfo.code,
      detail: parentAbortInfo.detail,
    });
    return child;
  }

  get signal(): AbortSignal {
    return this.abortController.signal;
  }

  get settlement(): SettlementState {
    return this.currentSettlement;
  }

  get abortInfo(): JobAbortInfo | null {
    return this.frozenAbortInfo;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  reportProgress(detail?: string): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.lastProgressAt = Math.max(this.clock(), this.lastProgressAt + 1);
    this.parent.onChildProgress(detail);
  }

  pause(options?: PauseStallOptions): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    const autoResumeMs = options?.autoResumeMs ?? this.defaultAutoResumeMs;
    if (
      autoResumeMs !== undefined &&
      (!Number.isFinite(autoResumeMs) || autoResumeMs <= 0)
    ) {
      throw new JobWatcherConfigurationException(
        `Invalid child autoResumeMs: ${autoResumeMs}. Expected a positive finite number.`,
      );
    }

    this.paused = true;
    if (autoResumeMs !== undefined) {
      this.pausedUntil = this.clock() + autoResumeMs;
      this.parent.reconcileTickInterval(autoResumeMs);
    } else {
      this.pausedUntil = null;
    }
  }

  resume(): void {
    if (this.currentSettlement !== SettlementState.OPEN || !this.paused) {
      return;
    }
    this.paused = false;
    this.pausedUntil = null;
    this.lastProgressAt = Math.max(this.clock(), this.lastProgressAt + 1);
  }

  async withPausedStall<T>(
    fn: () => Promise<T>,
    options?: PauseStallOptions,
  ): Promise<T> {
    this.pause(options);
    try {
      return await fn();
    } finally {
      this.resume();
    }
  }

  cancel(code?: string, detail?: string): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.atomicChildAbort({
      category: JobAbortCategory.MANUAL_CANCEL,
      childId: this.id,
      code,
      detail,
    });
    this.parent.onChildClosed(this);
  }

  complete(): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.currentSettlement = SettlementState.COMPLETED;
    this.paused = false;
    this.pausedUntil = null;
    this.parent.onChildClosed(this);
  }

  evaluateOnParentTick(now: number): ChildTickVerdict {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return { kind: 'OK' };
    }

    if (this.paused && this.pausedUntil !== null && now >= this.pausedUntil) {
      this.paused = false;
      this.pausedUntil = null;
      this.lastProgressAt = Math.max(now, this.lastProgressAt + 1);
    }

    if (this.budgetMs !== undefined && now - this.startedAt >= this.budgetMs) {
      return {
        kind: this.isolateFailure ? 'EXCEEDED_ISOLATED' : 'EXCEEDED_PROPAGATE',
        category: JobAbortCategory.CHILD_BUDGET_EXCEEDED,
      };
    }

    if (
      !this.paused &&
      this.stallTimeoutMs !== undefined &&
      now - this.lastProgressAt >= this.stallTimeoutMs
    ) {
      return {
        kind: this.isolateFailure ? 'EXCEEDED_ISOLATED' : 'EXCEEDED_PROPAGATE',
        category: JobAbortCategory.CHILD_STALL_TIMEOUT,
      };
    }

    return { kind: 'OK' };
  }

  atomicChildAbort(draft: Omit<JobAbortInfo, 'abortedAt'>): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.currentSettlement = SettlementState.ABORTED;
    this.paused = false;
    this.pausedUntil = null;
    this.frozenAbortInfo = createFrozenAbortInfo({
      ...draft,
      childId: draft.childId ?? this.id,
      abortedAt: this.clock(),
    });
    this.abortController.abort(this.frozenAbortInfo);
  }

  abortFromParent(parentInfo: JobAbortInfo): void {
    this.atomicChildAbort({
      category: JobAbortCategory.PARENT_ABORTED,
      childId: this.id,
      code: parentInfo.code,
      detail: parentInfo.detail,
    });
  }

  completeFromParent(): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.currentSettlement = SettlementState.COMPLETED;
    this.paused = false;
    this.pausedUntil = null;
  }
}

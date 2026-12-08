import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  JobWatcherFactory,
  JobWatcherSession,
  JobWatcherSessionOptions,
} from '../../contracts/job-watcher.contract';
import { JobWatcherConfigurationException } from '../../domain/exceptions/job-watcher.exception';
import {
  ResolvedSessionDefaults,
  RootJobWatcherSession,
} from './root-job-watcher.session';

const DEFAULT_SURVEY_BUDGET_MS = 300_000;
const DEFAULT_SURVEY_STALL_TIMEOUT_MS = 60_000;
const DEFAULT_STALL_TIMEOUT_MS = 180_000;
const DEFAULT_HARD_MAX_DURATION_MS = 39_600_000;

@Injectable()
export class JobWatcherFactoryService implements JobWatcherFactory {
  constructor(@Optional() private readonly config?: ConfigService) {}

  createSession(options: JobWatcherSessionOptions = {}): JobWatcherSession {
    const defaults: ResolvedSessionDefaults = {
      surveyBudgetMs: this.resolvePositiveNumber(
        options.surveyBudgetMs,
        'JOB_WATCHER_SURVEY_BUDGET_MS',
        DEFAULT_SURVEY_BUDGET_MS,
      ),
      surveyStallTimeoutMs: this.resolvePositiveNumber(
        options.surveyStallTimeoutMs,
        'JOB_WATCHER_SURVEY_STALL_TIMEOUT_MS',
        DEFAULT_SURVEY_STALL_TIMEOUT_MS,
      ),
      stallTimeoutMs: this.resolvePositiveNumber(
        options.stallTimeoutMs,
        'JOB_WATCHER_STALL_TIMEOUT_MS',
        DEFAULT_STALL_TIMEOUT_MS,
      ),
      hardMaxDurationMs: this.resolvePositiveNumber(
        options.hardMaxDurationMs,
        'JOB_WATCHER_HARD_MAX_DURATION_MS',
        DEFAULT_HARD_MAX_DURATION_MS,
      ),
    };

    const session = new RootJobWatcherSession(options, defaults);
    if (options.autoStart !== false) {
      session.start();
    }
    return session;
  }

  private resolvePositiveNumber(
    override: number | undefined,
    envKey: string,
    fallback: number,
  ): number {
    if (override !== undefined) {
      if (!Number.isFinite(override) || override <= 0) {
        throw new JobWatcherConfigurationException(
          `Invalid ${envKey} override: ${override}. Expected a positive finite number.`,
        );
      }
      return override;
    }

    const raw = this.config?.get<string | number>(envKey);
    if (raw === undefined || raw === null || raw === '') {
      return fallback;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return fallback;
    }
    return parsed;
  }
}

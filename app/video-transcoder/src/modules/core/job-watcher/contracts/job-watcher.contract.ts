import { JobAbortCategory } from '../domain/enums/job-abort-category.enum';
import { SettlementState } from '../domain/enums/settlement-state.enum';
import { WatcherStage } from '../domain/enums/watcher-stage.enum';

export const JOB_WATCHER_FACTORY = Symbol('JOB_WATCHER_FACTORY');

/**
 * Immutable (Object.freeze) metadata attached to signal.reason and abortInfo when a session aborts.
 */
export interface JobAbortInfo {
  readonly category: JobAbortCategory;
  readonly code?: string;
  readonly conditionId?: string;
  readonly childId?: string;
  readonly detail?: string;
  readonly abortedAt: number;
}

/**
 * Capability-segregated progress & cancellation interface passed to execution workers.
 */
export interface JobProgressHooks {
  readonly signal: AbortSignal;
  readonly onProgress: (detail?: string) => void;
}

/**
 * Minimal context passed to each external pull condition check.
 */
export interface ConditionCheckContext {
  readonly elapsedMs: number;
  readonly isPaused: boolean;
  readonly hasProgressSinceLastCheck: boolean;
}

export interface ConditionCheckPass {
  readonly ok: true;
}

export interface ConditionCheckFail {
  readonly ok: false;
  readonly code?: string;
  readonly detail?: string;
}

export type ConditionCheckResult = ConditionCheckPass | ConditionCheckFail;

export interface JobWatchCondition {
  readonly id: string;
  readonly intervalMs: number;
  readonly timeoutMs: number;
  check(
    context: ConditionCheckContext,
    signal: AbortSignal,
  ): Promise<ConditionCheckResult | boolean> | ConditionCheckResult | boolean;
}

export interface PauseStallOptions {
  readonly autoResumeMs?: number;
}

export interface EnterExecutionStageOptions {
  readonly executionBudgetMs: number;
  readonly stallTimeoutMs?: number;
}

export interface ChildWatcherOptions {
  readonly id: string;
  readonly stallTimeoutMs?: number;
  readonly budgetMs?: number;
  readonly autoResumeMs?: number;
  /**
   * Default false: child stall or budget exceedance aborts the parent session
   * with CHILD_STALL_TIMEOUT / CHILD_BUDGET_EXCEEDED and childId.
   * If true: only the child signal is aborted and the child is removed from activeChildren.
   */
  readonly isolateFailure?: boolean;
}

export type WatcherCleanupHook = () => Promise<void> | void;

export interface JobWatcherSessionOptions {
  readonly surveyBudgetMs?: number;
  readonly surveyStallTimeoutMs?: number;
  readonly executionBudgetMs?: number;
  readonly stallTimeoutMs?: number;
  readonly hardMaxDurationMs?: number;
  readonly autoResumeMs?: number;
  readonly conditions?: ReadonlyArray<JobWatchCondition>;
  readonly externalSignal?: AbortSignal;
  readonly externalSignals?: ReadonlyArray<AbortSignal>;
  readonly autoStart?: boolean;
  readonly clock?: () => number;
}

export interface ChildJobWatcher {
  readonly id: string;
  readonly signal: AbortSignal;
  readonly settlement: SettlementState;
  readonly abortInfo: JobAbortInfo | null;
  readonly isPaused: boolean;
  readonly hooks: JobProgressHooks;

  reportProgress(detail?: string): void;
  pause(options?: PauseStallOptions): void;
  resume(): void;
  withPausedStall<T>(
    fn: () => Promise<T>,
    options?: PauseStallOptions,
  ): Promise<T>;
  cancel(code?: string, detail?: string): void;
  complete(): void;
}

export interface JobWatcherSession {
  readonly signal: AbortSignal;
  readonly settlement: SettlementState;
  readonly stage: WatcherStage;
  readonly abortInfo: JobAbortInfo | null;
  readonly isPaused: boolean;
  readonly effectiveBudgetMs: number;
  readonly hardMaxDurationMs: number;
  readonly activeChildCount: number;
  readonly hooks: JobProgressHooks;

  start(): void;
  reportProgress(detail?: string): void;
  enterExecutionStage(options: EnterExecutionStageOptions): number;
  extendExecutionBudget(additionalMs: number): number;

  pause(options?: PauseStallOptions): void;
  resume(): void;
  withPausedStall<T>(
    fn: () => Promise<T>,
    options?: PauseStallOptions,
  ): Promise<T>;

  createChild(options: ChildWatcherOptions): ChildJobWatcher;
  runChild<T>(
    options: ChildWatcherOptions,
    task: (hooks: JobProgressHooks, child: ChildJobWatcher) => Promise<T>,
  ): Promise<T>;

  onCleanup(hook: WatcherCleanupHook): () => void;
  cancelExternally(code: string, detail?: string): void;
  cancel(code?: string, detail?: string): void;
  complete(): void;
}

export interface JobWatcherFactory {
  createSession(options?: JobWatcherSessionOptions): JobWatcherSession;
}

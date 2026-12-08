import {
  ChildJobWatcher,
  ChildWatcherOptions,
  EnterExecutionStageOptions,
  JobAbortInfo,
  JobProgressHooks,
  JobWatchCondition,
  JobWatcherSession,
  JobWatcherSessionOptions,
  PauseStallOptions,
  WatcherCleanupHook,
} from '../../contracts/job-watcher.contract';
import { JobAbortCategory } from '../../domain/enums/job-abort-category.enum';
import { SettlementState } from '../../domain/enums/settlement-state.enum';
import { WatcherStage } from '../../domain/enums/watcher-stage.enum';
import {
  JobWatcherClosedException,
  JobWatcherConfigurationException,
} from '../../domain/exceptions/job-watcher.exception';
import { createFrozenAbortInfo } from '../../domain/value-objects/job-abort-info.vo';
import {
  ChildJobWatcherSession,
  ChildParentBridge,
} from './child-job-watcher.session';
import { ConditionSlot } from './condition-slot';

export interface ResolvedSessionDefaults {
  readonly surveyBudgetMs: number;
  readonly surveyStallTimeoutMs: number;
  readonly stallTimeoutMs: number;
  readonly hardMaxDurationMs: number;
}

function assertPositiveFinite(value: number, fieldName: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new JobWatcherConfigurationException(
      `Invalid ${fieldName}: ${value}. Expected a positive finite number.`,
    );
  }
  return value;
}

function extractSignalReasonDetail(reason: unknown): string | undefined {
  if (reason === undefined || reason === null) {
    return undefined;
  }
  if (reason instanceof Error) {
    return reason.message;
  }
  if (typeof reason === 'string') {
    return reason;
  }
  return undefined;
}

export class RootJobWatcherSession
  implements JobWatcherSession, ChildParentBridge
{
  readonly hooks: JobProgressHooks;

  private readonly abortController = new AbortController();
  private currentSettlement: SettlementState = SettlementState.OPEN;
  private currentStage: WatcherStage;
  private frozenAbortInfo: JobAbortInfo | null = null;

  private readonly clock: () => number;
  private started = false;
  private startedAt: number;
  private lastProgressAt: number;

  private readonly surveyBudgetMs: number;
  private executionBudgetMs: number;
  private readonly defaultExecutionStallTimeoutMs: number;
  private activeStallTimeoutMs: number;
  private readonly maxHardDurationMs: number;
  private readonly defaultAutoResumeMs: number | undefined;

  private paused = false;
  private pausedUntil: number | null = null;
  private tickIntervalMs = 1000;
  private masterTimer: ReturnType<typeof setInterval> | null = null;

  private readonly activeChildren = new Set<ChildJobWatcherSession>();
  private readonly conditions: ReadonlyArray<JobWatchCondition>;
  private conditionSlots: ConditionSlot[] = [];
  private readonly externalSignals: ReadonlyArray<AbortSignal>;
  private readonly externalSignalCleanups: Array<() => void> = [];
  private readonly cleanupHooks = new Set<WatcherCleanupHook>();

  constructor(
    options: JobWatcherSessionOptions,
    defaults: ResolvedSessionDefaults,
  ) {
    this.clock = options.clock ?? Date.now;
    this.startedAt = this.clock();
    this.lastProgressAt = this.startedAt;

    this.maxHardDurationMs = assertPositiveFinite(
      options.hardMaxDurationMs ?? defaults.hardMaxDurationMs,
      'hardMaxDurationMs',
    );
    this.surveyBudgetMs = assertPositiveFinite(
      options.surveyBudgetMs ?? defaults.surveyBudgetMs,
      'surveyBudgetMs',
    );
    const surveyStallTimeoutMs = assertPositiveFinite(
      options.surveyStallTimeoutMs ?? defaults.surveyStallTimeoutMs,
      'surveyStallTimeoutMs',
    );
    this.defaultExecutionStallTimeoutMs = assertPositiveFinite(
      options.stallTimeoutMs ?? defaults.stallTimeoutMs,
      'stallTimeoutMs',
    );

    if (options.autoResumeMs !== undefined) {
      assertPositiveFinite(options.autoResumeMs, 'autoResumeMs');
    }
    this.defaultAutoResumeMs = options.autoResumeMs;

    if (options.executionBudgetMs !== undefined) {
      const execBudget = assertPositiveFinite(
        options.executionBudgetMs,
        'executionBudgetMs',
      );
      this.currentStage = WatcherStage.EXECUTION;
      this.executionBudgetMs = Math.min(execBudget, this.maxHardDurationMs);
      this.activeStallTimeoutMs = this.defaultExecutionStallTimeoutMs;
    } else {
      this.currentStage = WatcherStage.SURVEY;
      this.executionBudgetMs = 0;
      this.activeStallTimeoutMs = surveyStallTimeoutMs;
    }

    const conditions = options.conditions ?? [];
    const seenConditionIds = new Set<string>();
    for (const condition of conditions) {
      if (!condition.id || condition.id.trim().length === 0) {
        throw new JobWatcherConfigurationException(
          'Condition id must be a non-empty string.',
        );
      }
      if (seenConditionIds.has(condition.id)) {
        throw new JobWatcherConfigurationException(
          `Duplicate condition id "${condition.id}".`,
        );
      }
      seenConditionIds.add(condition.id);
      assertPositiveFinite(
        condition.intervalMs,
        `condition("${condition.id}").intervalMs`,
      );
      assertPositiveFinite(
        condition.timeoutMs,
        `condition("${condition.id}").timeoutMs`,
      );
    }
    this.conditions = conditions;

    const uniqueSignals = new Set<AbortSignal>();
    if (options.externalSignal) {
      uniqueSignals.add(options.externalSignal);
    }
    if (options.externalSignals) {
      for (const sig of options.externalSignals) {
        if (sig) {
          uniqueSignals.add(sig);
        }
      }
    }
    this.externalSignals = [...uniqueSignals];

    this.hooks = Object.freeze({
      signal: this.abortController.signal,
      onProgress: (detail?: string) => this.reportProgress(detail),
    });
  }

  get signal(): AbortSignal {
    return this.abortController.signal;
  }

  get settlement(): SettlementState {
    return this.currentSettlement;
  }

  get stage(): WatcherStage {
    return this.currentStage;
  }

  get abortInfo(): JobAbortInfo | null {
    return this.frozenAbortInfo;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  get effectiveBudgetMs(): number {
    const stageBudget =
      this.currentStage === WatcherStage.SURVEY
        ? this.surveyBudgetMs
        : this.executionBudgetMs;
    return Math.min(stageBudget, this.maxHardDurationMs);
  }

  get hardMaxDurationMs(): number {
    return this.maxHardDurationMs;
  }

  get activeChildCount(): number {
    return this.activeChildren.size;
  }

  start(): void {
    if (this.currentSettlement !== SettlementState.OPEN || this.started) {
      return;
    }
    this.started = true;
    this.startedAt = this.clock();
    this.lastProgressAt = this.startedAt;
    this.conditionSlots = this.conditions.map(
      (condition) => new ConditionSlot(condition, this.startedAt),
    );

    for (const extSignal of this.externalSignals) {
      if (extSignal.aborted) {
        this.atomicAbort({
          category: JobAbortCategory.EXTERNAL_ABORT,
          code: 'EXTERNAL_SIGNAL_ABORTED',
          detail: extractSignalReasonDetail(extSignal.reason),
        });
        return;
      }

      const listener = () => {
        this.atomicAbort({
          category: JobAbortCategory.EXTERNAL_ABORT,
          code: 'EXTERNAL_SIGNAL_ABORTED',
          detail: extractSignalReasonDetail(extSignal.reason),
        });
      };
      extSignal.addEventListener('abort', listener, { once: true });
      this.externalSignalCleanups.push(() => {
        extSignal.removeEventListener('abort', listener);
      });
    }

    this.tickIntervalMs = this.computeTargetTickInterval();
    this.masterTimer = setInterval(
      () => this.onMasterTick(),
      this.tickIntervalMs,
    );
  }

  reportProgress(_detail?: string): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.lastProgressAt = Math.max(this.clock(), this.lastProgressAt + 1);
  }

  enterExecutionStage(options: EnterExecutionStageOptions): number {
    if (this.currentSettlement !== SettlementState.OPEN) {
      throw new JobWatcherClosedException(
        `Cannot enter execution stage when session is ${this.currentSettlement}.`,
      );
    }

    const executionBudgetMs = assertPositiveFinite(
      options.executionBudgetMs,
      'executionBudgetMs',
    );
    if (options.stallTimeoutMs !== undefined) {
      assertPositiveFinite(options.stallTimeoutMs, 'stallTimeoutMs');
    }

    this.currentStage = WatcherStage.EXECUTION;
    this.executionBudgetMs = Math.min(
      executionBudgetMs,
      this.maxHardDurationMs,
    );
    this.activeStallTimeoutMs =
      options.stallTimeoutMs ?? this.defaultExecutionStallTimeoutMs;
    this.lastProgressAt = Math.max(this.clock(), this.lastProgressAt + 1);

    this.reconcileTickInterval(this.computeTargetTickInterval());
    return this.effectiveBudgetMs;
  }

  extendExecutionBudget(additionalMs: number): number {
    if (this.currentStage === WatcherStage.SURVEY) {
      throw new JobWatcherConfigurationException(
        'Cannot extend execution budget while session is in SURVEY stage.',
      );
    }
    assertPositiveFinite(additionalMs, 'additionalMs');

    if (this.currentSettlement !== SettlementState.OPEN) {
      return this.effectiveBudgetMs;
    }

    this.executionBudgetMs = Math.min(
      this.executionBudgetMs + additionalMs,
      this.maxHardDurationMs,
    );
    return this.effectiveBudgetMs;
  }

  pause(options?: PauseStallOptions): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    const autoResumeMs = options?.autoResumeMs ?? this.defaultAutoResumeMs;
    if (autoResumeMs !== undefined) {
      assertPositiveFinite(autoResumeMs, 'autoResumeMs');
    }

    this.paused = true;
    if (autoResumeMs !== undefined) {
      this.pausedUntil = this.clock() + autoResumeMs;
      this.reconcileTickInterval(autoResumeMs);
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

  createChild(options: ChildWatcherOptions): ChildJobWatcher {
    if (!options.id || options.id.trim().length === 0) {
      throw new JobWatcherConfigurationException(
        'Child watcher id must be a non-empty string.',
      );
    }

    if (this.currentSettlement === SettlementState.COMPLETED) {
      throw new JobWatcherClosedException(
        'Cannot create child watcher on a COMPLETED session.',
      );
    }

    if (this.currentSettlement === SettlementState.ABORTED) {
      return ChildJobWatcherSession.createPreAborted(
        options.id,
        this.frozenAbortInfo!,
        this.clock,
      );
    }

    if (options.stallTimeoutMs !== undefined) {
      assertPositiveFinite(options.stallTimeoutMs, 'child.stallTimeoutMs');
    }
    if (options.budgetMs !== undefined) {
      assertPositiveFinite(options.budgetMs, 'child.budgetMs');
    }
    if (options.autoResumeMs !== undefined) {
      assertPositiveFinite(options.autoResumeMs, 'child.autoResumeMs');
    }

    for (const existing of this.activeChildren) {
      if (existing.id === options.id) {
        throw new JobWatcherConfigurationException(
          `Duplicate active child watcher id "${options.id}".`,
        );
      }
    }

    const child = new ChildJobWatcherSession(options, this.clock, this);
    this.activeChildren.add(child);

    if (options.stallTimeoutMs !== undefined) {
      this.reconcileTickInterval(options.stallTimeoutMs);
    }
    if (options.budgetMs !== undefined) {
      this.reconcileTickInterval(options.budgetMs);
    }

    return child;
  }

  async runChild<T>(
    options: ChildWatcherOptions,
    task: (hooks: JobProgressHooks, child: ChildJobWatcher) => Promise<T>,
  ): Promise<T> {
    const child = this.createChild(options);
    try {
      const result = await task(child.hooks, child);
      child.complete();
      return result;
    } finally {
      if (child instanceof ChildJobWatcherSession) {
        if (child.settlement === SettlementState.OPEN) {
          child.cancel('CHILD_TASK_FAILED');
        } else {
          this.activeChildren.delete(child);
        }
      }
    }
  }

  onCleanup(hook: WatcherCleanupHook): () => void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      void Promise.resolve()
        .then(() => hook())
        .catch(() => undefined);
      return () => undefined;
    }
    this.cleanupHooks.add(hook);
    return () => {
      this.cleanupHooks.delete(hook);
    };
  }

  cancelExternally(code: string, detail?: string): void {
    this.atomicAbort({
      category: JobAbortCategory.EXTERNAL_ABORT,
      code,
      detail,
    });
  }

  cancel(code?: string, detail?: string): void {
    this.atomicAbort({
      category: JobAbortCategory.MANUAL_CANCEL,
      code,
      detail,
    });
  }

  complete(): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.currentSettlement = SettlementState.COMPLETED;
    this.teardownOwnSources();

    const children = [...this.activeChildren];
    this.activeChildren.clear();
    for (const child of children) {
      child.completeFromParent();
    }

    this.runCleanupHooks();
  }

  onChildProgress(detail?: string): void {
    this.reportProgress(detail);
  }

  onChildClosed(child: ChildJobWatcherSession): void {
    this.activeChildren.delete(child);
  }

  reconcileTickInterval(candidateMs: number): void {
    const clamped = Math.max(1, Math.min(1000, Math.floor(candidateMs)));
    if (clamped >= this.tickIntervalMs) {
      return;
    }
    this.tickIntervalMs = clamped;
    if (this.started && this.currentSettlement === SettlementState.OPEN) {
      if (this.masterTimer !== null) {
        clearInterval(this.masterTimer);
      }
      this.masterTimer = setInterval(
        () => this.onMasterTick(),
        this.tickIntervalMs,
      );
    }
  }

  private computeTargetTickInterval(): number {
    const candidates: number[] = [
      1000,
      this.activeStallTimeoutMs,
      this.effectiveBudgetMs,
      this.maxHardDurationMs,
    ];

    if (this.paused && this.pausedUntil !== null) {
      candidates.push(Math.max(1, this.pausedUntil - this.clock()));
    }

    for (const condition of this.conditions) {
      candidates.push(condition.intervalMs);
    }

    for (const child of this.activeChildren) {
      if (child.stallTimeoutMs !== undefined) {
        candidates.push(child.stallTimeoutMs);
      }
      if (child.budgetMs !== undefined) {
        candidates.push(child.budgetMs);
      }
    }

    return Math.max(1, Math.min(1000, Math.floor(Math.min(...candidates))));
  }

  private onMasterTick(): void {
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }

    const now = this.clock();
    const elapsed = now - this.startedAt;

    if (this.paused && this.pausedUntil !== null && now >= this.pausedUntil) {
      this.resume();
    }

    if (elapsed >= this.maxHardDurationMs) {
      this.atomicAbort({
        category: JobAbortCategory.HARD_MAX_DURATION_EXCEEDED,
        detail: `Hard max duration ${this.maxHardDurationMs}ms exceeded`,
      });
      return;
    }

    if (
      this.currentStage === WatcherStage.SURVEY &&
      elapsed >= this.effectiveBudgetMs
    ) {
      this.atomicAbort({
        category: JobAbortCategory.SURVEY_BUDGET_EXCEEDED,
        detail: `Survey budget ${this.effectiveBudgetMs}ms exceeded`,
      });
      return;
    }

    if (
      this.currentStage === WatcherStage.EXECUTION &&
      elapsed >= this.effectiveBudgetMs
    ) {
      this.atomicAbort({
        category: JobAbortCategory.EXECUTION_BUDGET_EXCEEDED,
        detail: `Execution budget ${this.effectiveBudgetMs}ms exceeded`,
      });
      return;
    }

    if (
      !this.paused &&
      now - this.lastProgressAt >= this.activeStallTimeoutMs
    ) {
      this.atomicAbort({
        category: JobAbortCategory.STALL_TIMEOUT,
        detail: `No progress reported for ${this.activeStallTimeoutMs}ms`,
      });
      return;
    }

    for (const child of [...this.activeChildren]) {
      const verdict = child.evaluateOnParentTick(now);
      if (verdict.kind === 'EXCEEDED_ISOLATED') {
        child.atomicChildAbort({
          category: verdict.category,
          childId: child.id,
        });
        this.activeChildren.delete(child);
      } else if (verdict.kind === 'EXCEEDED_PROPAGATE') {
        child.atomicChildAbort({
          category: verdict.category,
          childId: child.id,
        });
        this.activeChildren.delete(child);
        this.atomicAbort({
          category: verdict.category,
          childId: child.id,
        });
        return;
      }
    }

    for (const slot of this.conditionSlots) {
      if (slot.shouldRun(now)) {
        void slot.execute(
          now,
          this.startedAt,
          this.lastProgressAt,
          this.paused,
          () => this.currentSettlement === SettlementState.OPEN,
          (draft) => this.atomicAbort(draft),
        );
      }
    }
  }

  private atomicAbort(draft: Omit<JobAbortInfo, 'abortedAt'>): void {
    // Step 1: Synchronous atomic state lock (zero await)
    if (this.currentSettlement !== SettlementState.OPEN) {
      return;
    }
    this.currentSettlement = SettlementState.ABORTED;

    // Step 2: Freeze immutable abort metadata
    this.frozenAbortInfo = createFrozenAbortInfo({
      ...draft,
      abortedAt: this.clock(),
    });

    // Step 3: Teardown all parent event sources
    this.teardownOwnSources();

    // Step 4: Synchronously propagate abort to all active children
    const children = [...this.activeChildren];
    this.activeChildren.clear();
    for (const child of children) {
      child.abortFromParent(this.frozenAbortInfo);
    }

    // Step 5: Dispatch AbortController signal last (re-entrant calls are blocked by Step 1)
    this.abortController.abort(this.frozenAbortInfo);

    this.runCleanupHooks();
  }

  private teardownOwnSources(): void {
    if (this.masterTimer !== null) {
      clearInterval(this.masterTimer);
      this.masterTimer = null;
    }
    this.paused = false;
    this.pausedUntil = null;

    for (const cleanup of this.externalSignalCleanups) {
      cleanup();
    }
    this.externalSignalCleanups.length = 0;

    for (const slot of this.conditionSlots) {
      slot.cancelInFlight();
    }
  }

  private runCleanupHooks(): void {
    const hooks = [...this.cleanupHooks];
    this.cleanupHooks.clear();
    for (const hook of hooks) {
      void Promise.resolve()
        .then(() => hook())
        .catch(() => undefined);
    }
  }
}

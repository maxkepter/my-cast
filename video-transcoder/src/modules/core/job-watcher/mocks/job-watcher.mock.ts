import {
  ChildJobWatcher,
  ChildWatcherOptions,
  EnterExecutionStageOptions,
  JobAbortInfo,
  JobProgressHooks,
  JobWatcherFactory,
  JobWatcherSession,
  JobWatcherSessionOptions,
  PauseStallOptions,
  WatcherCleanupHook,
} from '../contracts/job-watcher.contract';
import { JobAbortCategory } from '../domain/enums/job-abort-category.enum';
import { SettlementState } from '../domain/enums/settlement-state.enum';
import { WatcherStage } from '../domain/enums/watcher-stage.enum';
import { createFrozenAbortInfo } from '../domain/value-objects/job-abort-info.vo';

export function createMockJobProgressHooks(
  abortController: AbortController = new AbortController(),
): JobProgressHooks {
  return {
    signal: abortController.signal,
    onProgress: () => undefined,
  };
}

export function createMockJobWatcherSession(
  overrides: Partial<JobWatcherSession> = {},
): JobWatcherSession {
  const abortController = new AbortController();
  let settlement: SettlementState = SettlementState.OPEN;
  let stage: WatcherStage = WatcherStage.SURVEY;
  let abortInfo: JobAbortInfo | null = null;
  let isPaused = false;
  let effectiveBudgetMs = 300_000;
  const hardMaxDurationMs = 39_600_000;
  const activeChildIds = new Set<string>();

  const hooks: JobProgressHooks = {
    signal: abortController.signal,
    onProgress: () => undefined,
  };

  const triggerAbort = (
    category: JobAbortCategory,
    code?: string,
    detail?: string,
  ): void => {
    if (settlement !== SettlementState.OPEN) {
      return;
    }
    settlement = SettlementState.ABORTED;
    abortInfo = createFrozenAbortInfo({
      category,
      code,
      detail,
      abortedAt: Date.now(),
    });
    abortController.abort(abortInfo);
  };

  const createChild = (options: ChildWatcherOptions): ChildJobWatcher => {
    const childController = new AbortController();
    let childSettlement = SettlementState.OPEN;
    let childAbortInfo: JobAbortInfo | null = null;
    let childPaused = false;
    activeChildIds.add(options.id);

    const childHooks: JobProgressHooks = {
      signal: childController.signal,
      onProgress: () => undefined,
    };

    return {
      id: options.id,
      get signal() {
        return childController.signal;
      },
      get settlement() {
        return childSettlement;
      },
      get abortInfo() {
        return childAbortInfo;
      },
      get isPaused() {
        return childPaused;
      },
      hooks: childHooks,
      reportProgress: () => undefined,
      pause: () => {
        childPaused = true;
      },
      resume: () => {
        childPaused = false;
      },
      withPausedStall: async <T>(
        fn: () => Promise<T>,
        _opts?: PauseStallOptions,
      ): Promise<T> => {
        childPaused = true;
        try {
          return await fn();
        } finally {
          childPaused = false;
        }
      },
      cancel: (code?: string, detail?: string) => {
        if (childSettlement !== SettlementState.OPEN) {
          return;
        }
        childSettlement = SettlementState.ABORTED;
        childAbortInfo = createFrozenAbortInfo({
          category: JobAbortCategory.MANUAL_CANCEL,
          childId: options.id,
          code,
          detail,
          abortedAt: Date.now(),
        });
        activeChildIds.delete(options.id);
        childController.abort(childAbortInfo);
      },
      complete: () => {
        if (childSettlement !== SettlementState.OPEN) {
          return;
        }
        childSettlement = SettlementState.COMPLETED;
        activeChildIds.delete(options.id);
      },
    };
  };

  const baseSession: JobWatcherSession = {
    get signal() {
      return abortController.signal;
    },
    get settlement() {
      return settlement;
    },
    get stage() {
      return stage;
    },
    get abortInfo() {
      return abortInfo;
    },
    get isPaused() {
      return isPaused;
    },
    get effectiveBudgetMs() {
      return effectiveBudgetMs;
    },
    get hardMaxDurationMs() {
      return hardMaxDurationMs;
    },
    get activeChildCount() {
      return activeChildIds.size;
    },
    hooks,
    start: () => undefined,
    reportProgress: () => undefined,
    enterExecutionStage: (options: EnterExecutionStageOptions) => {
      stage = WatcherStage.EXECUTION;
      effectiveBudgetMs = Math.min(
        options.executionBudgetMs,
        hardMaxDurationMs,
      );
      return effectiveBudgetMs;
    },
    extendExecutionBudget: (additionalMs: number) => {
      effectiveBudgetMs = Math.min(
        effectiveBudgetMs + additionalMs,
        hardMaxDurationMs,
      );
      return effectiveBudgetMs;
    },
    pause: () => {
      isPaused = true;
    },
    resume: () => {
      isPaused = false;
    },
    withPausedStall: async <T>(
      fn: () => Promise<T>,
      _options?: PauseStallOptions,
    ): Promise<T> => {
      isPaused = true;
      try {
        return await fn();
      } finally {
        isPaused = false;
      }
    },
    createChild,
    runChild: async <T>(
      options: ChildWatcherOptions,
      task: (
        childHooks: JobProgressHooks,
        child: ChildJobWatcher,
      ) => Promise<T>,
    ): Promise<T> => {
      const child = createChild(options);
      try {
        const result = await task(child.hooks, child);
        child.complete();
        return result;
      } finally {
        activeChildIds.delete(options.id);
      }
    },
    onCleanup: (_hook: WatcherCleanupHook) => () => undefined,
    cancelExternally: (code: string, detail?: string) => {
      triggerAbort(JobAbortCategory.EXTERNAL_ABORT, code, detail);
    },
    cancel: (code?: string, detail?: string) => {
      triggerAbort(JobAbortCategory.MANUAL_CANCEL, code, detail);
    },
    complete: () => {
      if (settlement !== SettlementState.OPEN) {
        return;
      }
      settlement = SettlementState.COMPLETED;
    },
  };

  return Object.assign(baseSession, overrides);
}

export function createMockJobWatcherFactory(
  session?: JobWatcherSession,
): JobWatcherFactory {
  return {
    createSession: (_options?: JobWatcherSessionOptions) =>
      session ?? createMockJobWatcherSession(),
  };
}

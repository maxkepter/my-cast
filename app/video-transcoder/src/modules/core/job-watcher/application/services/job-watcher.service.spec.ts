import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConditionCheckContext,
  JobWatchCondition,
} from '../../contracts/job-watcher.contract';
import { JobAbortCategory } from '../../domain/enums/job-abort-category.enum';
import { SettlementState } from '../../domain/enums/settlement-state.enum';
import { WatcherStage } from '../../domain/enums/watcher-stage.enum';
import {
  JobWatcherClosedException,
  JobWatcherConfigurationException,
} from '../../domain/exceptions/job-watcher.exception';
import {
  createMockJobProgressHooks,
  createMockJobWatcherFactory,
  createMockJobWatcherSession,
} from '../../mocks/job-watcher.mock';
import { JobWatcherFactoryService } from './job-watcher-factory.service';

describe('JobWatcherFactoryService & RootJobWatcherSession', () => {
  let factory: JobWatcherFactoryService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T00:00:00.000Z'));
    factory = new JobWatcherFactoryService();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('configuration & validation', () => {
    it('reads defaults from ConfigService and falls back on invalid env values', () => {
      const mockConfig = {
        get: vi.fn((key: string) => {
          const map: Record<string, string> = {
            JOB_WATCHER_SURVEY_BUDGET_MS: '45000',
            JOB_WATCHER_SURVEY_STALL_TIMEOUT_MS: '15000',
            JOB_WATCHER_STALL_TIMEOUT_MS: 'invalid',
            JOB_WATCHER_HARD_MAX_DURATION_MS: '-10',
          };
          return map[key];
        }),
      } as unknown as ConfigService;

      const configuredFactory = new JobWatcherFactoryService(mockConfig);
      const session = configuredFactory.createSession();

      expect(session.effectiveBudgetMs).toBe(45_000);
      expect(session.hardMaxDurationMs).toBe(39_600_000);
      session.complete();
    });

    it('throws JobWatcherConfigurationException for invalid numeric options and duplicate ids', () => {
      expect(() => factory.createSession({ surveyBudgetMs: 0 })).toThrow(
        JobWatcherConfigurationException,
      );
      expect(() => factory.createSession({ stallTimeoutMs: -5 })).toThrow(
        JobWatcherConfigurationException,
      );
      expect(() =>
        factory.createSession({ hardMaxDurationMs: Number.NaN }),
      ).toThrow(JobWatcherConfigurationException);
      expect(() =>
        factory.createSession({
          conditions: [
            { id: '', intervalMs: 100, timeoutMs: 50, check: () => true },
          ],
        }),
      ).toThrow(JobWatcherConfigurationException);
      expect(() =>
        factory.createSession({
          conditions: [
            { id: 'dup', intervalMs: 100, timeoutMs: 50, check: () => true },
            { id: 'dup', intervalMs: 200, timeoutMs: 50, check: () => true },
          ],
        }),
      ).toThrow(JobWatcherConfigurationException);
    });

    it('throws when extending budget in SURVEY stage or mutating a COMPLETED session', () => {
      const session = factory.createSession({
        surveyBudgetMs: 10_000,
        surveyStallTimeoutMs: 5_000,
      });

      expect(() => session.extendExecutionBudget(1_000)).toThrow(
        JobWatcherConfigurationException,
      );

      session.complete();
      expect(() =>
        session.enterExecutionStage({ executionBudgetMs: 5_000 }),
      ).toThrow(JobWatcherClosedException);
      expect(() => session.createChild({ id: 'late-child' })).toThrow(
        JobWatcherClosedException,
      );
    });

    it('returns a pre-aborted child when createChild is called on an ABORTED session', () => {
      const session = factory.createSession({
        surveyBudgetMs: 10_000,
        surveyStallTimeoutMs: 5_000,
      });
      session.cancel('EARLY_STOP', 'stopped');

      const child = session.createChild({ id: 'after-abort' });
      expect(child.settlement).toBe(SettlementState.ABORTED);
      expect(child.signal.aborted).toBe(true);
      expect(child.abortInfo?.category).toBe(JobAbortCategory.PARENT_ABORTED);
      expect(child.abortInfo?.childId).toBe('after-abort');
    });
  });

  describe('Master Tick, monotonic progress & 2-phase budgets', () => {
    it('supports monotonic reportProgress within the same millisecond and aborts on STALL_TIMEOUT', () => {
      const session = factory.createSession({
        surveyBudgetMs: 10_000,
        surveyStallTimeoutMs: 100,
      });

      // Multiple progress reports in the same millisecond
      session.hooks.onProgress('step-1');
      session.hooks.onProgress('step-2');
      expect(session.settlement).toBe(SettlementState.OPEN);

      vi.advanceTimersByTime(90);
      expect(session.settlement).toBe(SettlementState.OPEN);

      session.reportProgress('keep-alive');
      vi.advanceTimersByTime(90);
      expect(session.settlement).toBe(SettlementState.OPEN);

      vi.advanceTimersByTime(20);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(JobAbortCategory.STALL_TIMEOUT);
      expect(session.signal.aborted).toBe(true);
    });

    it('aborts with SURVEY_BUDGET_EXCEEDED when survey budget expires', () => {
      const session = factory.createSession({
        surveyBudgetMs: 150,
        surveyStallTimeoutMs: 500,
      });

      vi.advanceTimersByTime(150);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.SURVEY_BUDGET_EXCEEDED,
      );
    });

    it('transitions SURVEY -> EXECUTION, resets stall clock, extends budget, and enforces EXECUTION_BUDGET_EXCEEDED', () => {
      const session = factory.createSession({
        surveyBudgetMs: 200,
        surveyStallTimeoutMs: 100,
        stallTimeoutMs: 120,
        hardMaxDurationMs: 500,
      });

      vi.advanceTimersByTime(80);
      const effective = session.enterExecutionStage({
        executionBudgetMs: 300,
      });
      expect(effective).toBe(300);
      expect(session.stage).toBe(WatcherStage.EXECUTION);

      // Should not stall at 100ms because enterExecutionStage reset lastProgressAt & switched stallTimeoutMs to 120ms
      vi.advanceTimersByTime(50);
      expect(session.settlement).toBe(SettlementState.OPEN);

      // Extend budget beyond hardMaxDurationMs -> clamped to 500
      const extended = session.extendExecutionBudget(1000);
      expect(extended).toBe(500);

      // Keep alive past 300ms up to hardMaxDurationMs (500ms)
      session.reportProgress();
      for (let i = 0; i < 4; i++) {
        vi.advanceTimersByTime(80);
        session.reportProgress();
      }
      expect(session.settlement).toBe(SettlementState.OPEN);

      vi.advanceTimersByTime(100);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.HARD_MAX_DURATION_EXCEEDED,
      );
    });

    it('supports direct 1-phase EXECUTION initialization and EXECUTION_BUDGET_EXCEEDED', () => {
      const session = factory.createSession({
        executionBudgetMs: 200,
        stallTimeoutMs: 500,
        hardMaxDurationMs: 1000,
      });

      expect(session.stage).toBe(WatcherStage.EXECUTION);
      expect(session.effectiveBudgetMs).toBe(200);

      vi.advanceTimersByTime(200);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.EXECUTION_BUDGET_EXCEEDED,
      );
    });
  });

  describe('pause, resume, autoResumeMs & withPausedStall', () => {
    it('pauses stall detection without pausing budget or condition checks, and auto-resumes', async () => {
      const conditionSpy = vi.fn(() => true);
      const session = factory.createSession({
        executionBudgetMs: 300,
        stallTimeoutMs: 50,
        conditions: [
          {
            id: 'lease',
            intervalMs: 40,
            timeoutMs: 20,
            check: conditionSpy,
          },
        ],
      });

      session.pause({ autoResumeMs: 120 });
      expect(session.isPaused).toBe(true);

      // Advance 100ms (> stallTimeoutMs=50) while paused -> still OPEN, conditions still ran
      await vi.advanceTimersByTimeAsync(100);
      expect(session.settlement).toBe(SettlementState.OPEN);
      expect(session.isPaused).toBe(true);
      expect(conditionSpy).toHaveBeenCalled();

      // Advance 25ms -> autoResumeMs (120ms) triggers resume and resets lastProgressAt
      await vi.advanceTimersByTimeAsync(25);
      expect(session.isPaused).toBe(false);
      expect(session.settlement).toBe(SettlementState.OPEN);

      // Now stallTimeoutMs (50ms) applies again (next 40ms tick after 120+50=170 is at t=200ms)
      await vi.advanceTimersByTimeAsync(80);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(JobAbortCategory.STALL_TIMEOUT);
    });

    it('still enforces EXECUTION_BUDGET_EXCEEDED while paused', () => {
      const session = factory.createSession({
        executionBudgetMs: 100,
        stallTimeoutMs: 50,
      });

      session.pause();
      vi.advanceTimersByTime(100);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.EXECUTION_BUDGET_EXCEEDED,
      );
    });

    it('resumes in finally when withPausedStall rejects', async () => {
      const session = factory.createSession({
        executionBudgetMs: 500,
        stallTimeoutMs: 100,
      });

      await expect(
        session.withPausedStall(async () => {
          expect(session.isPaused).toBe(true);
          throw new Error('transient');
        }),
      ).rejects.toThrow('transient');

      expect(session.isPaused).toBe(false);
      session.complete();
    });
  });

  describe('ConditionSlot (multi-slot, timeout, failure, Stale-Result Guard)', () => {
    it('tracks independent hasProgressSinceLastCheck per slot and prevents overlapping inFlight checks', async () => {
      const fastContexts: ConditionCheckContext[] = [];
      const slowContexts: ConditionCheckContext[] = [];

      let resolveSlow!: (v: boolean) => void;
      const slowCondition: JobWatchCondition = {
        id: 'slow',
        intervalMs: 100,
        timeoutMs: 250,
        check: (ctx) => {
          slowContexts.push(ctx);
          return new Promise<boolean>((resolve) => {
            resolveSlow = resolve;
          });
        },
      };

      const fastCondition: JobWatchCondition = {
        id: 'fast',
        intervalMs: 40,
        timeoutMs: 20,
        check: (ctx) => {
          fastContexts.push(ctx);
          return true;
        },
      };

      const session = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
        conditions: [fastCondition, slowCondition],
      });

      // Report progress at t=10ms -> both fast (at 40ms) and slow (at 100ms) should see hasProgressSinceLastCheck = true
      await vi.advanceTimersByTimeAsync(10);
      session.reportProgress('tick');

      await vi.advanceTimersByTimeAsync(30); // t=40ms -> fast runs
      expect(fastContexts).toHaveLength(1);
      expect(fastContexts[0].hasProgressSinceLastCheck).toBe(true);

      await vi.advanceTimersByTimeAsync(40); // t=80ms -> fast runs again with no new progress
      expect(fastContexts).toHaveLength(2);
      expect(fastContexts[1].hasProgressSinceLastCheck).toBe(false);

      await vi.advanceTimersByTimeAsync(40); // t=120ms (tick=40ms) -> slow runs and STILL sees hasProgressSinceLastCheck = true
      expect(slowContexts).toHaveLength(1);
      expect(slowContexts[0].hasProgressSinceLastCheck).toBe(true);

      // Advance to t=240ms while slow is still inFlight -> slow must NOT be invoked a second time
      await vi.advanceTimersByTimeAsync(120);
      expect(slowContexts).toHaveLength(1);

      resolveSlow(true);
      await Promise.resolve();
      session.complete();
    });

    it('aborts with CONDITION_TIMEOUT when condition exceeds timeoutMs and ignores stale resolution', async () => {
      let resolveLate!: (v: boolean) => void;
      let capturedSignal!: AbortSignal;

      const session = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
        conditions: [
          {
            id: 'hang-check',
            intervalMs: 30,
            timeoutMs: 25,
            check: (_ctx, signal) => {
              capturedSignal = signal;
              return new Promise<boolean>((resolve) => {
                resolveLate = resolve;
              });
            },
          },
        ],
      });

      vi.advanceTimersByTime(30); // triggers check
      vi.advanceTimersByTime(25); // triggers timeout

      expect(capturedSignal.aborted).toBe(true);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.CONDITION_TIMEOUT,
      );
      expect(session.abortInfo?.conditionId).toBe('hang-check');

      // Late resolution after timeout must be safely ignored
      resolveLate(false);
      await Promise.resolve();
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.CONDITION_TIMEOUT,
      );
    });

    it('aborts with CONDITION_FAILED on { ok: false, code, detail } and ignores late rejections after complete()', async () => {
      const session1 = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
        conditions: [
          {
            id: 'lease-check',
            intervalMs: 20,
            timeoutMs: 15,
            check: async () => ({
              ok: false,
              code: 'LEASE_LOST',
              detail: 'Attempt superseded',
            }),
          },
        ],
      });

      await vi.advanceTimersByTimeAsync(20);
      expect(session1.settlement).toBe(SettlementState.ABORTED);
      expect(session1.abortInfo?.category).toBe(
        JobAbortCategory.CONDITION_FAILED,
      );
      expect(session1.abortInfo?.code).toBe('LEASE_LOST');
      expect(session1.abortInfo?.conditionId).toBe('lease-check');

      // Stale rejection after complete()
      let rejectLate!: (err: Error) => void;
      const session2 = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
        conditions: [
          {
            id: 'late-reject',
            intervalMs: 20,
            timeoutMs: 100,
            check: () =>
              new Promise<boolean>((_resolve, reject) => {
                rejectLate = reject;
              }),
          },
        ],
      });

      vi.advanceTimersByTime(20);
      session2.complete();
      rejectLate(new Error('late network error'));
      await Promise.resolve();

      expect(session2.settlement).toBe(SettlementState.COMPLETED);
      expect(session2.signal.aborted).toBe(false);
    });
  });

  describe('Push signals, atomic idempotency & cleanup', () => {
    it('handles pre-aborted externalSignal and 0ms runtime push signals, and removes listeners on complete()', () => {
      const preAborted = new AbortController();
      preAborted.abort('ALREADY_DOWN');

      const s1 = factory.createSession({
        externalSignal: preAborted.signal,
      });
      expect(s1.settlement).toBe(SettlementState.ABORTED);
      expect(s1.abortInfo?.category).toBe(JobAbortCategory.EXTERNAL_ABORT);
      expect(s1.abortInfo?.detail).toBe('ALREADY_DOWN');

      const extA = new AbortController();
      const extB = new AbortController();
      const s2 = factory.createSession({
        externalSignals: [extA.signal, extB.signal],
      });

      extB.abort(new Error('AMQP_DISCONNECTED'));
      expect(s2.settlement).toBe(SettlementState.ABORTED);
      expect(s2.abortInfo?.category).toBe(JobAbortCategory.EXTERNAL_ABORT);
      expect(s2.abortInfo?.detail).toBe('AMQP_DISCONNECTED');

      const extC = new AbortController();
      const removeSpy = vi.spyOn(extC.signal, 'removeEventListener');
      const s3 = factory.createSession({ externalSignal: extC.signal });
      s3.complete();
      expect(removeSpy).toHaveBeenCalledTimes(1);
      expect(s3.signal.aborted).toBe(false);
      expect(s3.abortInfo).toBeNull();
    });

    it('is 100% idempotent and safe against re-entrant cancel/complete inside abort listener', async () => {
      const session = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
      });

      let abortCalls = 0;
      const cleanupOk = vi.fn();
      const cleanupThrows = vi.fn(() => {
        throw new Error('cleanup failure');
      });

      session.onCleanup(cleanupThrows);
      session.onCleanup(cleanupOk);

      session.signal.addEventListener('abort', () => {
        abortCalls++;
        session.cancel('REENTRANT');
        session.complete();
        session.cancelExternally('REENTRANT_EXT');
      });

      session.cancelExternally('LEASE_LOST', 'lost');
      session.cancel('SECOND');

      expect(abortCalls).toBe(1);
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(Object.isFrozen(session.abortInfo)).toBe(true);
      expect(session.abortInfo?.category).toBe(JobAbortCategory.EXTERNAL_ABORT);
      expect(session.abortInfo?.code).toBe('LEASE_LOST');

      await Promise.resolve();
      expect(cleanupThrows).toHaveBeenCalledTimes(1);
      expect(cleanupOk).toHaveBeenCalledTimes(1);
    });
  });

  describe('Hierarchical ChildJobWatcher', () => {
    it('propagates progress to parent and aborts parent + siblings when isolateFailure is false', () => {
      const session = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 120,
      });

      const childA = session.createChild({
        id: 'transcode-720p',
        stallTimeoutMs: 80,
      });
      const childB = session.createChild({
        id: 'transcode-480p',
        stallTimeoutMs: 200,
      });

      expect(session.activeChildCount).toBe(2);

      // Child progress keeps parent alive past parent's 120ms stallTimeoutMs
      vi.advanceTimersByTime(60);
      childA.hooks.onProgress('frame-10');
      vi.advanceTimersByTime(70); // parent at 130ms, childA at 70ms since last progress -> both alive
      expect(session.settlement).toBe(SettlementState.OPEN);

      // Now childA stalls for >= 80ms -> next tick at t=160ms propagates to parent and sibling childB
      vi.advanceTimersByTime(30);
      expect(childA.settlement).toBe(SettlementState.ABORTED);
      expect(childA.abortInfo?.category).toBe(
        JobAbortCategory.CHILD_STALL_TIMEOUT,
      );
      expect(session.settlement).toBe(SettlementState.ABORTED);
      expect(session.abortInfo?.category).toBe(
        JobAbortCategory.CHILD_STALL_TIMEOUT,
      );
      expect(session.abortInfo?.childId).toBe('transcode-720p');
      expect(childB.settlement).toBe(SettlementState.ABORTED);
      expect(childB.abortInfo?.category).toBe(JobAbortCategory.PARENT_ABORTED);
      expect(session.activeChildCount).toBe(0);
    });

    it('isolates child failure when isolateFailure is true', () => {
      const session = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
      });

      const isolated = session.createChild({
        id: 'optional-thumbnail',
        budgetMs: 50,
        isolateFailure: true,
      });
      const healthy = session.createChild({
        id: 'main-stream',
        budgetMs: 500,
      });

      vi.advanceTimersByTime(60);
      expect(isolated.settlement).toBe(SettlementState.ABORTED);
      expect(isolated.abortInfo?.category).toBe(
        JobAbortCategory.CHILD_BUDGET_EXCEEDED,
      );
      expect(session.settlement).toBe(SettlementState.OPEN);
      expect(healthy.settlement).toBe(SettlementState.OPEN);
      expect(session.activeChildCount).toBe(1);

      healthy.complete();
      expect(session.activeChildCount).toBe(0);
      session.complete();
    });

    it('cleans up activeChildren in runChild() on both success and failure', async () => {
      const session = factory.createSession({
        executionBudgetMs: 1000,
        stallTimeoutMs: 500,
      });

      const value = await session.runChild({ id: 'task-ok' }, async (hooks) => {
        hooks.onProgress('done');
        return 42;
      });
      expect(value).toBe(42);
      expect(session.activeChildCount).toBe(0);

      await expect(
        session.runChild({ id: 'task-err' }, async () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect(session.activeChildCount).toBe(0);

      session.complete();
    });
  });

  describe('Contract mocks', () => {
    it('provides working mock factory, session, and progress hooks', async () => {
      const hooks = createMockJobProgressHooks();
      expect(hooks.signal.aborted).toBe(false);
      hooks.onProgress('test');

      const mockSession = createMockJobWatcherSession();
      const mockFactory = createMockJobWatcherFactory(mockSession);
      const created = mockFactory.createSession();

      expect(created).toBe(mockSession);
      const res = await created.runChild({ id: 'c1' }, async () => 'ok');
      expect(res).toBe('ok');

      created.cancelExternally('LEASE_LOST', 'mock');
      expect(created.signal.aborted).toBe(true);
      expect(created.abortInfo?.category).toBe(JobAbortCategory.EXTERNAL_ABORT);
      expect(Object.isFrozen(created.abortInfo)).toBe(true);
    });
  });
});

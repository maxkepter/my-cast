export const JOB_WATCHDOG_FACTORY = Symbol('JOB_WATCHDOG_FACTORY');
export type WatchdogAbortReason =
  | 'LEASE_LOST'
  | 'PRE_PROBE_TIMEOUT'
  | 'IDLE_STREAM_TIMEOUT'
  | 'STALL_TIMEOUT'
  | 'MAX_DURATION_EXCEEDED'
  | 'AMQP_DISCONNECTED'
  | 'MANUAL_STOP';

export interface JobWatchdogSessionOptions {
  eventId: string;
  consumer: string;
  attemptId: string;
  leaseTtlSeconds?: number;
  renewIntervalMs?: number;
  preProbeTimeoutMs?: number;
  idleStreamTimeoutMs?: number;
  stallTimeoutMs?: number;
  hardMaxDurationMs?: number;
}
export interface JobWatchdogSession {
  readonly signal: AbortSignal;
  readonly abortReason: WatchdogAbortReason | null;
  readonly maxDurationMs: number | null;
  start(): void;
  recordProgress(detail?: string): void;
  recordStreamChunk(bytes?: number): void;
  activatePostProbeBudget(
    durationSec: number,
    renditions: ReadonlyArray<{ height: number }>,
  ): number;
  pauseStallTimer(): void;
  resumeStallTimer(): void;
  stop(): void;
}
export interface JobWatchdogFactory {
  createSession(options: JobWatchdogSessionOptions): JobWatchdogSession;
  computeDynamicMaxDurationMs(
    durationSec: number,
    renditions: ReadonlyArray<{ height: number }>,
  ): number;
}

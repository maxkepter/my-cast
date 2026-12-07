import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import {
  INBOX_SERVICE,
  InboxServiceContract,
} from '../../contracts/inbox/inbox';
import {
  JobWatchdogFactory,
  JobWatchdogSession,
  JobWatchdogSessionOptions,
  WatchdogAbortReason,
} from '../../contracts/watchdog/job-watchdog';

@Injectable()
export class JobWatchdogFactoryService implements JobWatchdogFactory {
  constructor(
    @Inject(INBOX_SERVICE) private readonly inbox: InboxServiceContract,
    private readonly amqp: AmqpConnection,
    @Optional() private readonly config?: ConfigService,
  ) {}
  computeDynamicMaxDurationMs(
    durationSec: number,
    renditions: ReadonlyArray<{ height: number }>,
  ): number {
    const weighted = renditions.reduce(
      (sum, r) =>
        sum +
        (r.height <= 360
          ? 1
          : r.height <= 480
            ? 1.5
            : r.height <= 720
              ? 2.5
              : 4.5),
      0,
    );
    return Math.min(
      39600000,
      Math.max(600000, 300000 + Math.max(0, durationSec) * weighted * 1000),
    );
  }
  createSession(options: JobWatchdogSessionOptions): JobWatchdogSession {
    const config = this.config;
    const configured = (key: string, fallback: number) => {
      const value = Number(config?.get(key, fallback));
      return Number.isFinite(value) && value > 0 ? value : fallback;
    };
    return new Session(
      {
        ...options,
        leaseTtlSeconds:
          options.leaseTtlSeconds ?? configured('INBOX_LEASE_TTL_SECONDS', 120),
        renewIntervalMs:
          options.renewIntervalMs ??
          configured('WATCHDOG_RENEW_INTERVAL_MS', 30000),
        preProbeTimeoutMs:
          options.preProbeTimeoutMs ??
          configured('WATCHDOG_PRE_PROBE_TIMEOUT_MS', 300000),
        idleStreamTimeoutMs:
          options.idleStreamTimeoutMs ??
          configured('WATCHDOG_IDLE_STREAM_TIMEOUT_MS', 60000),
        stallTimeoutMs:
          options.stallTimeoutMs ??
          configured('WATCHDOG_STALL_TIMEOUT_MS', 180000),
        hardMaxDurationMs: Math.min(
          39600000,
          options.hardMaxDurationMs ??
            configured('WATCHDOG_HARD_MAX_MS', 39600000),
        ),
      },
      this.inbox,
      this.amqp,
      this,
    );
  }
}

class Session implements JobWatchdogSession {
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  abortReason: WatchdogAbortReason | null = null;
  maxDurationMs: number | null = null;
  private started = 0;
  private progress = 0;
  private lastRenewed = 0;
  private lastChunk = 0;
  private paused = false;
  private timer?: NodeJS.Timeout;
  private renewing = false;
  private readonly emitters: Array<{
    on: (event: string, fn: () => void) => unknown;
    removeListener: (event: string, fn: () => void) => unknown;
  }> = [];
  private readonly disconnect = () => this.abort('AMQP_DISCONNECTED');
  constructor(
    private readonly options: JobWatchdogSessionOptions,
    private readonly inbox: InboxServiceContract,
    private readonly amqp: AmqpConnection,
    private readonly factory: JobWatchdogFactoryService,
  ) {}
  private abort(reason: WatchdogAbortReason) {
    if (!this.signal.aborted) {
      this.abortReason = reason;
      this.controller.abort(reason);
      this.cleanup();
    }
  }
  private cleanup() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    for (const e of this.emitters) {
      e.removeListener('close', this.disconnect);
      e.removeListener('disconnect', this.disconnect);
    }
    this.emitters.length = 0;
  }
  start() {
    if (this.timer || this.signal.aborted) return;
    this.started = this.progress = this.lastChunk = Date.now();
    this.lastRenewed = this.progress;
    this.lastProgressAtRenewal = this.progress;
    const amqp = this.amqp as unknown as {
      managedConnection?: unknown;
      channel?: unknown;
      connection?: unknown;
      channels?: Record<string, unknown>;
      on?: (event: string, fn: (data?: { err?: unknown }) => void) => unknown;
      removeListener?: (
        event: string,
        fn: (data?: { err?: unknown }) => void,
      ) => unknown;
    };
    for (const candidate of [
      amqp.managedConnection,
      amqp.channel,
      amqp.connection,
      ...Object.values(amqp.channels ?? {}),
    ]) {
      const e = candidate as (typeof this.emitters)[number] | undefined;
      if (
        e &&
        typeof e.on === 'function' &&
        typeof e.removeListener === 'function'
      ) {
        e.on('close', this.disconnect);
        e.on('disconnect', this.disconnect);
        this.emitters.push(e);
      }
    }
    const interval = this.options.renewIntervalMs ?? 30000;
    this.timer = setInterval(
      () => void this.tick(),
      Math.max(
        1,
        Math.min(
          1000,
          interval,
          this.options.preProbeTimeoutMs ?? 300000,
          this.options.idleStreamTimeoutMs ?? 60000,
          this.options.stallTimeoutMs ?? 180000,
          this.options.hardMaxDurationMs ?? 39600000,
        ),
      ),
    );
  }
  private async tick() {
    const now = Date.now();
    if (this.maxDurationMs === null) {
      if (now - this.started >= (this.options.preProbeTimeoutMs ?? 300000))
        return this.abort('PRE_PROBE_TIMEOUT');
      if (now - this.lastChunk >= (this.options.idleStreamTimeoutMs ?? 60000))
        return this.abort('IDLE_STREAM_TIMEOUT');
    } else if (now - this.started >= this.maxDurationMs)
      return this.abort('MAX_DURATION_EXCEEDED');
    if (
      !this.paused &&
      now - this.progress >= (this.options.stallTimeoutMs ?? 180000)
    )
      return this.abort('STALL_TIMEOUT');
    if (
      !this.renewing &&
      now - this.lastRenewed >= (this.options.renewIntervalMs ?? 30000)
    ) {
      this.lastRenewed = now;
      if (this.paused || this.progress > this.lastProgressAtRenewal) {
        this.renewing = true;
        this.lastProgressAtRenewal = this.progress;
        try {
          if (
            !(await this.inbox.renewLease(
              this.options.eventId,
              this.options.consumer,
              this.options.attemptId,
              this.options.leaseTtlSeconds,
            ))
          )
            this.abort('LEASE_LOST');
        } catch {
          this.abort('LEASE_LOST');
        } finally {
          this.renewing = false;
        }
      }
    }
  }
  private lastProgressAtRenewal = 0;
  recordProgress(_detail?: string) {
    this.progress = Math.max(Date.now(), this.progress + 1);
  }
  recordStreamChunk(_bytes?: number) {
    this.lastChunk = Date.now();
    this.recordProgress();
  }
  activatePostProbeBudget(
    durationSec: number,
    renditions: ReadonlyArray<{ height: number }>,
  ) {
    this.maxDurationMs = Math.min(
      this.options.hardMaxDurationMs ?? 39600000,
      39600000,
      this.factory.computeDynamicMaxDurationMs(durationSec, renditions),
    );
    this.recordProgress();
    return this.maxDurationMs;
  }
  pauseStallTimer() {
    this.paused = true;
  }
  resumeStallTimer() {
    this.paused = false;
    this.recordProgress();
  }
  stop() {
    this.abort('MANUAL_STOP');
  }
}

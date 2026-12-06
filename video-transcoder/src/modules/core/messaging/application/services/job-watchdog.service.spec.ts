import { EventEmitter } from 'events';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { JobWatchdogFactoryService } from './job-watchdog.service';

describe('JobWatchdogFactoryService', () => {
  afterEach(() => vi.useRealTimers());
  it('caps dynamic maximum at 11 hours', () => {
    const svc = new JobWatchdogFactoryService(
      { renewLease: vi.fn() } as never,
      {} as never,
    );
    expect(svc.computeDynamicMaxDurationMs(1e9, [{ height: 1080 }])).toBe(
      39600000,
    );
  });
  it('uses watchdog configuration and aborts at pre-probe timeout', () => {
    vi.useFakeTimers();
    const svc = new JobWatchdogFactoryService(
      { renewLease: vi.fn() } as never,
      {} as never,
      { get: (_k: string, fallback: number) => fallback } as never,
    );
    const session = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
      preProbeTimeoutMs: 5,
    });
    session.start();
    vi.advanceTimersByTime(5);
    expect(session.abortReason).toBe('PRE_PROBE_TIMEOUT');
  });
  it('aborts immediately on AMQP disconnect and removes listeners', () => {
    const emitter = new EventEmitter();
    const svc = new JobWatchdogFactoryService(
      { renewLease: vi.fn() } as never,
      { managedConnection: emitter } as never,
    );
    const session = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
    });
    session.start();
    emitter.emit('disconnect');
    expect(session.abortReason).toBe('AMQP_DISCONNECTED');
    expect(emitter.listenerCount('disconnect')).toBe(0);
  });
  it('renews only after progress and aborts on lost lease', async () => {
    vi.useFakeTimers();
    const renewLease = vi.fn().mockResolvedValue(false);
    const svc = new JobWatchdogFactoryService(
      { renewLease } as never,
      {} as never,
    );
    const session = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
      renewIntervalMs: 10,
      idleStreamTimeoutMs: 1000,
      stallTimeoutMs: 1000,
    });
    session.start();
    session.recordProgress();
    await vi.advanceTimersByTimeAsync(10);
    expect(renewLease).toHaveBeenCalledOnce();
    expect(session.abortReason).toBe('LEASE_LOST');
  });
  it('aborts on idle stream and hard maximum duration', async () => {
    vi.useFakeTimers();
    const svc = new JobWatchdogFactoryService(
      { renewLease: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    const idle = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
      idleStreamTimeoutMs: 10,
    });
    idle.start();
    await vi.advanceTimersByTimeAsync(10);
    expect(idle.abortReason).toBe('IDLE_STREAM_TIMEOUT');
    const max = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
      hardMaxDurationMs: 20,
    });
    max.start();
    max.activatePostProbeBudget(1, [{ height: 360 }]);
    await vi.advanceTimersByTimeAsync(20);
    expect(max.abortReason).toBe('MAX_DURATION_EXCEEDED');
  });
  it('aborts on channel close and detaches listeners', () => {
    const channel = new EventEmitter();
    const svc = new JobWatchdogFactoryService(
      { renewLease: vi.fn() } as never,
      { channel } as never,
    );
    const session = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
    });
    session.start();
    channel.emit('close');
    expect(session.abortReason).toBe('AMQP_DISCONNECTED');
    expect(channel.listenerCount('close')).toBe(0);
  });
  it('pauses stall timer during backoff', async () => {
    vi.useFakeTimers();
    const svc = new JobWatchdogFactoryService(
      { renewLease: vi.fn().mockResolvedValue(true) } as never,
      {} as never,
    );
    const session = svc.createSession({
      eventId: 'e',
      consumer: 'c',
      attemptId: 'a',
      renewIntervalMs: 10,
      stallTimeoutMs: 15,
      idleStreamTimeoutMs: 1000,
    });
    session.start();
    session.pauseStallTimer();
    await vi.advanceTimersByTimeAsync(20);
    expect(session.abortReason).toBeNull();
    session.resumeStallTimer();
    await vi.advanceTimersByTimeAsync(20);
    expect(session.abortReason).toBe('STALL_TIMEOUT');
  });
});

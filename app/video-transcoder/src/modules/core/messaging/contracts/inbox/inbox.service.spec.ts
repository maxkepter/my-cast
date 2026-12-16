import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Handler } from '../../../../../common/application/handler';
import { InboxRepository } from '../../domain/repositories/inbox.repository.interface';
import { InboxStatus } from '../../domain/enums/inbox-status.enum';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';
import { TransportType } from '../topology-registry/topology-registry';
import { InboxService } from './inbox.service';

describe('InboxService', () => {
  let inboxRepository: InboxRepository;
  let service: InboxService;

  const req: InboxCreateReq = {
    eventId: '11111111-1111-1111-1111-111111111111',
    consumer: 'video-transcoder-consumer',
    eventType: 'video.uploaded',
    payload: '{"videoId":"v1"}',
    transport: TransportType.RABBITMQ,
    source: 'mycast.events',
  };

  const record: InboxRes = {
    id: '22222222-2222-2222-2222-222222222222',
    eventId: req.eventId,
    consumer: req.consumer,
    eventType: req.eventType,
    payload: req.payload,
    transport: req.transport,
    source: req.source,
    status: InboxStatus.PENDING,
    retryCount: 0,
    attemptId: null,
    lockedUntil: null,
    lastError: null,
    processedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  beforeEach(() => {
    inboxRepository = {
      claimForExecution: vi.fn(),
      tryInsert: vi.fn(),
      findByEventAndConsumer: vi.fn(),
      markAsProcessed: vi.fn().mockResolvedValue(true),
      markAsFailed: vi.fn().mockResolvedValue(true),
      deleteProcessedBefore: vi.fn(),
      claimWithLease: vi.fn(),
      renewLease: vi.fn(),
      verifyAttempt: vi.fn(),
      markFailedReleaseLease: vi.fn(),
      markExhausted: vi.fn(),
    };
    service = new InboxService(inboxRepository);
  });

  it('delegates CRUD/idempotency and lease methods to inboxRepository', async () => {
    const tx = { id: 'tx-1' };
    const before = new Date('2026-01-02T00:00:00Z');

    vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
      status: 'CLAIMED',
      record,
      claimToken: 0,
    });
    vi.mocked(inboxRepository.tryInsert).mockResolvedValue(true);
    vi.mocked(inboxRepository.findByEventAndConsumer).mockResolvedValue(record);
    vi.mocked(inboxRepository.markAsProcessed).mockResolvedValue(true);
    vi.mocked(inboxRepository.markAsFailed).mockResolvedValue(true);
    vi.mocked(inboxRepository.deleteProcessedBefore).mockResolvedValue(3);
    vi.mocked(inboxRepository.claimWithLease).mockResolvedValue({
      status: 'CLAIMED_NEW',
      inboxId: record.id,
      attemptId: 'att-1',
      retryCount: 0,
      lockedUntil: new Date('2026-01-01T00:02:00Z'),
    });
    vi.mocked(inboxRepository.renewLease).mockResolvedValue(true);
    vi.mocked(inboxRepository.verifyAttempt).mockResolvedValue(true);
    vi.mocked(inboxRepository.markFailedReleaseLease).mockResolvedValue(true);
    vi.mocked(inboxRepository.markExhausted).mockResolvedValue(true);

    expect(await service.tryInsert(req, tx)).toBe(true);
    expect(inboxRepository.tryInsert).toHaveBeenCalledWith(req, tx);

    expect(
      await service.findByEventAndConsumer(req.eventId, req.consumer),
    ).toEqual(record);
    expect(inboxRepository.findByEventAndConsumer).toHaveBeenCalledWith(
      req.eventId,
      req.consumer,
    );

    expect(await service.markAsProcessed(record.id, 0, tx)).toBe(true);
    expect(inboxRepository.markAsProcessed).toHaveBeenCalledWith(
      record.id,
      0,
      tx,
    );

    expect(await service.markAsFailed(record.id, 0, 'err')).toBe(true);
    expect(inboxRepository.markAsFailed).toHaveBeenCalledWith(
      record.id,
      0,
      'err',
      undefined,
    );

    expect(await service.deleteProcessedBefore(before)).toBe(3);
    expect(inboxRepository.deleteProcessedBefore).toHaveBeenCalledWith(before);

    expect((await service.claimWithLease(req)).status).toBe('CLAIMED_NEW');
    expect(inboxRepository.claimWithLease).toHaveBeenCalledWith(req, {
      leaseTtlSeconds: 120,
      maxRetries: 7,
    });

    expect(await service.renewLease(req.eventId, req.consumer, 'att-1')).toBe(
      true,
    );
    expect(inboxRepository.renewLease).toHaveBeenCalledWith(
      req.eventId,
      req.consumer,
      'att-1',
      120,
    );

    expect(
      await service.verifyAttempt(req.eventId, req.consumer, 'att-1'),
    ).toBe(true);
    expect(inboxRepository.verifyAttempt).toHaveBeenCalledWith(
      req.eventId,
      req.consumer,
      'att-1',
    );

    expect(
      await service.markFailedReleaseLease(
        req.eventId,
        req.consumer,
        'att-1',
        'err',
      ),
    ).toBe(true);
    expect(inboxRepository.markFailedReleaseLease).toHaveBeenCalledWith(
      req.eventId,
      req.consumer,
      'att-1',
      'err',
    );

    expect(
      await service.markExhausted(req.eventId, req.consumer, 'err', 'att-1'),
    ).toBe(true);
    expect(inboxRepository.markExhausted).toHaveBeenCalledWith(
      req.eventId,
      req.consumer,
      'err',
      'att-1',
    );
  });

  it('executeOnce runs handler, marks processed, and returns true on first insert', async () => {
    const tx = { id: 'tx-exec' };
    const data = { videoId: 'v1' };
    const handler = {
      handle: vi.fn().mockResolvedValue(undefined),
    } as unknown as Handler<typeof data>;

    vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
      status: 'CLAIMED',
      record,
      claimToken: 0,
    });
    vi.mocked(inboxRepository.tryInsert).mockResolvedValue(true);
    vi.mocked(inboxRepository.findByEventAndConsumer).mockResolvedValue(record);

    const result = await service.executeOnce(req, data, handler, tx);

    expect(result).toBe(true);
    expect(inboxRepository.claimForExecution).toHaveBeenCalledWith(
      req,
      expect.objectContaining({ maxRetries: 3 }),
      tx,
    );
    expect(inboxRepository.findByEventAndConsumer).not.toHaveBeenCalled();
    expect(handler.handle).toHaveBeenCalledWith(data);
    expect(inboxRepository.markAsProcessed).toHaveBeenCalledWith(
      record.id,
      0,
      tx,
    );
    expect(inboxRepository.markAsFailed).not.toHaveBeenCalled();
  });

  it('executeOnce returns false immediately on duplicate without running handler', async () => {
    const handler = {
      handle: vi.fn(),
    } as unknown as Handler<{ videoId: string }>;

    vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
      status: 'PROCESSED',
    });
    vi.mocked(inboxRepository.tryInsert).mockResolvedValue(false);

    const result = await service.executeOnce(req, { videoId: 'v1' }, handler);

    expect(result).toBe(false);
    expect(inboxRepository.findByEventAndConsumer).not.toHaveBeenCalled();
    expect(handler.handle).not.toHaveBeenCalled();
    expect(inboxRepository.markAsProcessed).not.toHaveBeenCalled();
    expect(inboxRepository.markAsFailed).not.toHaveBeenCalled();
  });

  it('handles exhausted transports and busy claims without invoking handler', async () => {
    const handler = { handle: vi.fn() } as unknown as Handler<unknown>;
    vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
      status: 'EXHAUSTED',
      record: { ...record, retryCount: 3 },
    });
    await expect(service.executeOnce(req, {}, handler)).rejects.toMatchObject({
      code: 'INBOX_MAX_RETRIES_EXCEEDED',
    });
    await expect(
      service.executeOnce(
        { ...req, transport: TransportType.REDIS_STREAM },
        {},
        handler,
      ),
    ).resolves.toBe(false);
    vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
      status: 'BUSY',
    });
    await expect(service.executeOnce(req, {}, handler)).rejects.toMatchObject({
      code: 'INBOX_BUSY',
    });
    expect(handler.handle).not.toHaveBeenCalled();
  });

  it.each([TransportType.RABBITMQ, TransportType.REDIS_STREAM])(
    'rejects stale owner completion and failure for %s',
    async (transport) => {
      const oldReq = { ...req, transport };
      vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
        status: 'CLAIMED',
        record,
        claimToken: 0,
      });
      vi.mocked(inboxRepository.markAsProcessed).mockResolvedValue(false);
      await expect(
        service.executeOnce(oldReq, {}, {
          handle: vi.fn(),
        } as unknown as Handler<unknown>),
      ).rejects.toMatchObject({ code: 'INBOX_OWNERSHIP_LOST' });
      const cause = new Error('handler failure');
      vi.mocked(inboxRepository.markAsFailed).mockResolvedValue(false);
      await expect(
        service.executeOnce(oldReq, {}, {
          handle: vi.fn().mockRejectedValue(cause),
        } as unknown as Handler<unknown>),
      ).rejects.toMatchObject({ code: 'INBOX_OWNERSHIP_LOST', cause });
    },
  );

  it('executeOnce marks failed and rethrows when handler throws', async () => {
    const boom = new Error('transcode failed');
    const handler = {
      handle: vi.fn().mockRejectedValue(boom),
    } as unknown as Handler<{ videoId: string }>;

    vi.mocked(inboxRepository.claimForExecution).mockResolvedValue({
      status: 'CLAIMED',
      record,
      claimToken: 0,
    });
    vi.mocked(inboxRepository.tryInsert).mockResolvedValue(true);
    vi.mocked(inboxRepository.findByEventAndConsumer).mockResolvedValue(record);

    await expect(
      service.executeOnce(req, { videoId: 'v1' }, handler),
    ).rejects.toThrow('transcode failed');

    expect(inboxRepository.markAsProcessed).not.toHaveBeenCalled();
    expect(inboxRepository.markAsFailed).toHaveBeenCalledWith(
      record.id,
      0,
      'transcode failed',
      undefined,
    );
  });
});

describe('fenced outbox transaction', () => {
  const params = { eventId: 'e', consumer: 'c', attemptId: 'a', events: [] };
  function setup(affected: number, fail = false) {
    let rolledBack = false;
    let predicate = '';
    const qb: any = {
      update: () => qb,
      set: () => qb,
      where: (sql: string) => {
        predicate = sql;
        return qb;
      },
      execute: async () => ({ affected }),
    };
    const manager = { createQueryBuilder: () => qb };
    const transaction = vi.fn(
      async (fn: (m: typeof manager) => Promise<boolean>) => {
        try {
          return await fn(manager);
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      },
    );
    const publishMany = vi.fn(async () => {
      if (fail) throw new Error('outbox failure');
      return [];
    });
    const service = new InboxService(
      {} as never,
      undefined,
      { transaction } as never,
      { publishMany } as never,
    );
    return {
      service,
      publishMany,
      manager,
      rolledBack: () => rolledBack,
      predicate: () => predicate,
    };
  }
  it.each(['completeWithOutbox', 'failTerminalWithOutbox'] as const)(
    '%s rolls back expired owner before outbox',
    async (method) => {
      const s = setup(0);
      expect(await s.service[method]({ ...params, error: 'err' })).toBe(false);
      expect(s.rolledBack()).toBe(true);
      expect(s.publishMany).not.toHaveBeenCalled();
      expect(s.predicate()).toContain('"lockedUntil" > now()');
    },
  );
  it('publishes within transaction and rolls back outbox errors', async () => {
    const ok = setup(1);
    expect(await ok.service.completeWithOutbox(params)).toBe(true);
    expect(ok.publishMany).toHaveBeenCalledWith([], ok.manager);
    const failed = setup(1, true);
    await expect(failed.service.completeWithOutbox(params)).rejects.toThrow(
      'outbox failure',
    );
    expect(failed.rolledBack()).toBe(true);
  });
});

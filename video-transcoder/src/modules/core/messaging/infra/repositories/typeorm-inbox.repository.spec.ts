import { EntityManager, Repository } from 'typeorm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransportType } from '../../contracts/topology-registry/topology-registry';
import { InboxEntity } from '../../domain/entities/inbox.entity';
import { InboxStatus } from '../../domain/enums/inbox-status.enum';
import { InboxCreateReq } from '../../dtos/req.dto';
import { TypeOrmInboxRepository } from './typeorm-inbox.repository';

function createReq(overrides: Partial<InboxCreateReq> = {}): InboxCreateReq {
  return {
    eventId: '11111111-1111-4111-8111-111111111111',
    consumer: 'transcoder-consumer',
    eventType: 'video.uploaded',
    payload: JSON.stringify({ videoId: 'v-1' }),
    transport: TransportType.RABBITMQ,
    source: 'video.exchange',
    ...overrides,
  };
}

function createEntity(overrides: Partial<InboxEntity> = {}): InboxEntity {
  const entity = InboxEntity.create(createReq());
  entity.id = 'inbox-uuid-1';
  entity.createdAt = new Date('2026-11-26T00:00:00.000Z');
  entity.updatedAt = new Date('2026-11-26T00:00:00.000Z');
  Object.assign(entity, overrides);
  return entity;
}

describe('TypeOrmInboxRepository', () => {
  let repo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let sut: TypeOrmInboxRepository;

  beforeEach(() => {
    repo = {
      findOne: vi.fn(),
      save: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    sut = new TypeOrmInboxRepository(
      repo as unknown as Repository<InboxEntity>,
    );
  });

  describe('tryInsert', () => {
    it('returns true when insert orIgnore creates a new row', async () => {
      const qb = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        execute: vi
          .fn()
          .mockResolvedValue({ identifiers: [{ id: 'inbox-1' }] }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const inserted = await sut.tryInsert(createReq());

      expect(inserted).toBe(true);
      expect(qb.into).toHaveBeenCalledWith(InboxEntity);
      expect(qb.values.mock.calls[0][0]).toBeInstanceOf(InboxEntity);
      expect(qb.orIgnore).toHaveBeenCalledTimes(1);
    });

    it('returns false when duplicate event+consumer is ignored', async () => {
      const qb = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ identifiers: [] }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const inserted = await sut.tryInsert(createReq());

      expect(inserted).toBe(false);
    });

    it('returns false when identifiers contains only null/undefined', async () => {
      const qb = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ identifiers: [null] }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const inserted = await sut.tryInsert(createReq());

      expect(inserted).toBe(false);
    });

    it('propagates EntityManager transaction when tx is provided', async () => {
      const qb = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        execute: vi
          .fn()
          .mockResolvedValue({ identifiers: [{ id: 'inbox-1' }] }),
      };
      const txRepo = { createQueryBuilder: vi.fn().mockReturnValue(qb) };
      const getRepositorySpy = vi.fn().mockReturnValue(txRepo);
      const em = Object.create(EntityManager.prototype) as EntityManager;
      em.getRepository = getRepositorySpy;

      const inserted = await sut.tryInsert(createReq(), em);

      expect(inserted).toBe(true);
      expect(getRepositorySpy).toHaveBeenCalledWith(InboxEntity);
      expect(txRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('findByEventAndConsumer', () => {
    it('returns null when no matching inbox record exists', async () => {
      repo.findOne.mockResolvedValue(null);

      const res = await sut.findByEventAndConsumer('ev-1', 'consumer-1');

      expect(res).toBeNull();
    });

    it('returns mapped InboxRes when matching record exists', async () => {
      const entity = createEntity();
      repo.findOne.mockResolvedValue(entity);

      const res = await sut.findByEventAndConsumer(
        entity.eventId,
        entity.consumer,
      );

      expect(repo.findOne).toHaveBeenCalledWith({
        where: { eventId: entity.eventId, consumer: entity.consumer },
      });
      expect(res).toEqual({
        id: entity.id,
        eventId: entity.eventId,
        consumer: entity.consumer,
        eventType: entity.eventType,
        payload: entity.payload,
        transport: entity.transport,
        source: entity.source,
        status: InboxStatus.PENDING,
        retryCount: 0,
        attemptId: null,
        lockedUntil: null,
        lastError: null,
        processedAt: null,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
      });
    });
  });

  describe('markAsProcessed', () => {
    it('fences legacy mutation to rows without lease or retry history', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 0 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb as never);
      await sut.markAsProcessed('id');
      expect(qb.where).toHaveBeenCalledWith(
        expect.stringContaining('"attemptId" IS NULL'),
        expect.any(Object),
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('uses transaction repository and fences processed update by active attempt', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 1 }),
      };
      const txRepo = { createQueryBuilder: vi.fn().mockReturnValue(qb) };
      const tx = { getRepository: vi.fn().mockReturnValue(txRepo) };

      await sut.markAsProcessed('id', tx, 'attempt');

      expect(tx.getRepository).toHaveBeenCalledWith(InboxEntity);
      expect(qb.update).toHaveBeenCalledWith(InboxEntity);
      expect(qb.set).toHaveBeenCalledWith({
        status: InboxStatus.PROCESSED,
        processedAt: expect.any(Function),
        lastError: null,
        lockedUntil: null,
      });
      expect(qb.set.mock.calls[0][0].processedAt()).toBe('now()');
      expect(qb.where).toHaveBeenCalledWith(
        'id = :id AND status = :status AND "attemptId" = :attemptId AND "lockedUntil" > now()',
        { id: 'id', status: InboxStatus.PENDING, attemptId: 'attempt' },
      );
      expect(qb.execute).toHaveBeenCalledOnce();
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });
    it('throws lease-lost when attempt-owned processed update affects no row', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 0 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb as never);
      await expect(
        sut.markAsProcessed('id', undefined, 'stale'),
      ).rejects.toMatchObject({ code: 'INBOX_LEASE_LOST' });
    });
  });

  describe('markAsFailed', () => {
    it('fences legacy failure mutation to rows without lease or retry history', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 0 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb as never);
      await sut.markAsFailed('id', 'boom');
      expect(qb.where).toHaveBeenCalledWith(
        expect.stringContaining('"attemptId" IS NULL'),
        expect.any(Object),
      );
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('does not increment retry count when releasing a failed active lease', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 1 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb as never);
      await sut.markFailedReleaseLease(
        'event',
        'consumer',
        'attempt',
        'failed',
      );
      expect(qb.set).toHaveBeenCalledWith({
        status: InboxStatus.FAILED,
        lastError: 'failed',
        lockedUntil: null,
        attemptId: null,
      });
    });
    it('increments retry count atomically and fences failure by active attempt', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 1 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb as never);

      await sut.markAsFailed('id', 'handler failed', 'attempt');

      expect(qb.update).toHaveBeenCalledWith(InboxEntity);
      expect(qb.set).toHaveBeenCalledWith({
        status: InboxStatus.FAILED,
        lastError: 'handler failed',
        lockedUntil: null,
        retryCount: expect.any(Function),
      });
      expect(qb.set.mock.calls[0][0].retryCount()).toBe('"retryCount" + 1');
      expect(qb.where).toHaveBeenCalledWith(
        'id = :id AND status = :status AND "attemptId" = :attemptId AND "lockedUntil" > now()',
        { id: 'id', status: InboxStatus.PENDING, attemptId: 'attempt' },
      );
      expect(qb.execute).toHaveBeenCalledOnce();
      expect(repo.save).not.toHaveBeenCalled();
    });
    it('throws lease-lost when attempt-owned failure update affects no row', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 0 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb as never);
      await expect(
        sut.markAsFailed('id', 'boom', 'stale'),
      ).rejects.toMatchObject({ code: 'INBOX_LEASE_LOST' });
    });
  });

  describe('deleteProcessedBefore', () => {
    it('deletes PROCESSED inbox rows before cutoff and returns affected count', async () => {
      const before = new Date('2026-11-20T00:00:00.000Z');
      const qb = {
        delete: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 4 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const count = await sut.deleteProcessedBefore(before);

      expect(qb.delete).toHaveBeenCalled();
      expect(qb.from).toHaveBeenCalledWith(InboxEntity);
      expect(qb.where).toHaveBeenCalledWith('status = :status', {
        status: InboxStatus.PROCESSED,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('processedAt < :before', {
        before,
      });
      expect(count).toBe(4);
    });

    it('returns 0 when affected is undefined', async () => {
      const qb = {
        delete: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({}),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const count = await sut.deleteProcessedBefore(new Date());
      expect(count).toBe(0);
    });
  });
});

describe('lease claim branches', () => {
  const req = {
    eventId: '11111111-1111-4111-8111-111111111111',
    consumer: 'c',
    eventType: 't',
    payload: '{}',
    transport: TransportType.RABBITMQ,
    source: 's',
  };
  const options = { leaseTtlSeconds: 120, maxRetries: 7 };
  function setup(
    initial: any,
    current: any,
    insert: any[] = [],
    reclaim: any[] = [],
  ) {
    const where: string[] = [];
    const results = [{ raw: insert }, { raw: reclaim }, { affected: 0 }];
    const qb: any = {
      insert: () => qb,
      into: () => qb,
      values: () => qb,
      orIgnore: () => qb,
      returning: () => qb,
      update: () => qb,
      set: () => qb,
      where: (sql: string) => {
        where.push(sql);
        return qb;
      },
      execute: vi.fn(async () => results.shift() ?? { affected: 0 }),
    };
    const repo: any = {
      createQueryBuilder: () => qb,
      findOne: vi
        .fn()
        .mockResolvedValueOnce(initial)
        .mockResolvedValue(current),
    };
    return { sut: new TypeOrmInboxRepository(repo), where, qb };
  }
  it('claims new row', async () => {
    const s = setup(null, null, [{ id: 'new' }]);
    expect((await s.sut.claimWithLease(req, options)).status).toBe(
      'CLAIMED_NEW',
    );
  });
  it('skips processed', async () => {
    const s = setup(
      { id: 'i', status: InboxStatus.PROCESSED, retryCount: 0 },
      null,
    );
    expect((await s.sut.claimWithLease(req, options)).status).toBe('PROCESSED');
  });
  it('claims expired retry', async () => {
    const s = setup(
      { id: 'i', status: InboxStatus.PENDING, retryCount: 0 },
      null,
      [],
      [{ retryCount: 1 }],
    );
    expect((await s.sut.claimWithLease(req, options)).status).toBe(
      'CLAIMED_RETRY',
    );
    expect(s.where[0]).toContain('"lockedUntil" <= now()');
  });
  it('reports busy after losing reclaim race', async () => {
    const row = {
      id: 'i',
      status: InboxStatus.PENDING,
      retryCount: 1,
      lockedUntil: new Date(),
    };
    const s = setup(row, row);
    expect((await s.sut.claimWithLease(req, options)).status).toBe(
      'BUSY_ACTIVE_LEASE',
    );
  });
  it('exhausts only eligible failed row', async () => {
    const row = { id: 'i', status: InboxStatus.FAILED, retryCount: 7 };
    const s = setup(row, row);
    expect((await s.sut.claimWithLease(req, options)).status).toBe('EXHAUSTED');
    expect(s.where[0]).toContain('"lockedUntil" <= now()');
  });
  it('classifies concurrent active owner as busy even at retry cap', async () => {
    const old = { id: 'i', status: InboxStatus.FAILED, retryCount: 7 };
    const active = {
      id: 'i',
      status: InboxStatus.PENDING,
      retryCount: 7,
      lockedUntil: new Date(),
    };
    const s = setup(old, active);
    expect((await s.sut.claimWithLease(req, options)).status).toBe(
      'BUSY_ACTIVE_LEASE',
    );
  });
});

describe('lease fencing predicates', () => {
  it('requires unexpired lease for renew, verify and failure release', async () => {
    const calls: string[] = [];
    const qb: any = {
      update: () => qb,
      set: () => qb,
      where: (s: string) => {
        calls.push(s);
        return qb;
      },
      execute: async () => ({ affected: 1 }),
      select: () => qb,
      getRawOne: async () => ({ ok: 1 }),
    };
    const sut = new TypeOrmInboxRepository({
      createQueryBuilder: () => qb,
    } as never);
    await sut.renewLease('e', 'c', 'a', 120);
    await sut.verifyAttempt('e', 'c', 'a');
    await sut.markFailedReleaseLease('e', 'c', 'a', 'err');
    expect(calls).toHaveLength(3);
    expect(calls.every((sql) => sql.includes('"lockedUntil" > now()'))).toBe(
      true,
    );
  });
});

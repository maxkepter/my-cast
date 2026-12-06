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

  describe('claimForExecution', () => {
    const options = { maxRetries: 3, stalePendingSeconds: 120 };

    function mockConflict(updateRows: InboxEntity[] = []) {
      const insert = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        returning: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ raw: [] }),
      };
      const update = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        returning: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ raw: updateRows }),
      };
      const select = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getRawAndEntities: vi.fn().mockImplementation(async () => {
          const row = await repo.findOne();
          return {
            entities: row ? [row] : [],
            raw: row ? [{ active: row.active ?? false }] : [],
          };
        }),
      };
      repo.createQueryBuilder
        .mockReturnValueOnce(insert)
        .mockReturnValueOnce(update)
        .mockReturnValueOnce(select);
      return { insert, update, select };
    }

    it.each([
      ['stale PENDING', 2, 3],
      ['FAILED', 1, 1],
    ])(
      'claims %s using conditional update with expected retry count',
      async (_, initialRetryCount, returnedRetryCount) => {
        const entity = createEntity({
          status: InboxStatus.PENDING,
          retryCount: returnedRetryCount,
        });
        const { update } = mockConflict([entity]);
        const result = await sut.claimForExecution(createReq(), options);
        expect(result.status).toBe('CLAIMED');
        expect(result.record?.retryCount).toBe(returnedRetryCount);
        if (result.status === 'CLAIMED') {
          expect(result.claimToken).toBe(returnedRetryCount);
        }
        expect(initialRetryCount).toBeLessThan(options.maxRetries);
        expect(update.where).toHaveBeenCalledWith(
          '"eventId" = :eventId AND consumer = :consumer',
          { eventId: entity.eventId, consumer: entity.consumer },
        );
        expect(update.andWhere).toHaveBeenCalledWith(
          '"retryCount" < :maxRetries',
          { maxRetries: 3 },
        );
        expect(update.andWhere).toHaveBeenCalledWith(
          expect.stringContaining('"updatedAt" <= now()'),
          {
            failed: InboxStatus.FAILED,
            pending: InboxStatus.PENDING,
            stalePendingSeconds: 120,
          },
        );
        const values = update.set.mock.calls[0][0];
        expect(values.retryCount()).toBe(
          `CASE WHEN status = '${InboxStatus.PENDING}' THEN "retryCount" + 1 ELSE "retryCount" END`,
        );
        expect(values.status).toBe(InboxStatus.PENDING);
        expect(update.returning).toHaveBeenCalledWith('*');
        expect(repo.findOne).not.toHaveBeenCalled();
      },
    );

    it.each([
      [
        'active PENDING',
        Object.assign(
          createEntity({ status: InboxStatus.PENDING, retryCount: 1 }),
          { active: true },
        ),
        'BUSY',
      ],
      [
        'active PENDING at cap',
        Object.assign(
          createEntity({ status: InboxStatus.PENDING, retryCount: 3 }),
          { active: true },
        ),
        'BUSY',
      ],
      [
        'exhausted FAILED',
        createEntity({ status: InboxStatus.FAILED, retryCount: 3 }),
        'EXHAUSTED',
      ],
      [
        'exhausted PENDING',
        createEntity({ status: InboxStatus.PENDING, retryCount: 4 }),
        'EXHAUSTED',
      ],
      [
        'PROCESSED at retry limit',
        createEntity({ status: InboxStatus.PROCESSED, retryCount: 3 }),
        'PROCESSED',
      ],
      ['missing row after conflict', null, 'BUSY'],
    ])(
      'returns %s outcome when conditional update affects zero rows',
      async (_, current, status) => {
        mockConflict();
        repo.findOne.mockResolvedValue(current);
        const result = await sut.claimForExecution(createReq(), options);
        expect(result.status).toBe(status);
        expect(repo.findOne).toHaveBeenCalled();
        if (status === 'EXHAUSTED')
          expect(result.record?.retryCount).toBe(current?.retryCount);
      },
    );

    it('handles concurrent conditional update winner and zero-row loser', async () => {
      const winner = Object.assign(createEntity({ retryCount: 2 }), {
        active: true,
      });
      const insert = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        returning: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ raw: [] }),
      };
      const update = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        returning: vi.fn().mockReturnThis(),
        execute: vi
          .fn()
          .mockResolvedValueOnce({ raw: [winner] })
          .mockResolvedValueOnce({ raw: [] }),
      };
      const select = {
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        getRawAndEntities: vi
          .fn()
          .mockResolvedValue({ entities: [winner], raw: [{ active: true }] }),
      };
      repo.createQueryBuilder
        .mockReturnValueOnce(insert)
        .mockReturnValueOnce(insert)
        .mockReturnValueOnce(update)
        .mockReturnValueOnce(update)
        .mockReturnValueOnce(select);
      const results = await Promise.all([
        sut.claimForExecution(createReq(), options),
        sut.claimForExecution(createReq(), options),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([
        'BUSY',
        'CLAIMED',
      ]);
      expect(update.execute).toHaveBeenCalledTimes(2);
    });

    it('atomically inserts and claims new event', async () => {
      const entity = createEntity();
      const qb = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        returning: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ raw: [entity] }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);
      const result = await sut.claimForExecution(createReq(), {
        maxRetries: 3,
        stalePendingSeconds: 120,
      });
      expect(result.status).toBe('CLAIMED');
      expect(qb.orIgnore).toHaveBeenCalled();
      expect(qb.returning).toHaveBeenCalledWith('*');
    });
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
        lastError: null,
        processedAt: null,
        createdAt: entity.createdAt,
        updatedAt: entity.updatedAt,
      });
    });
  });

  describe('markAsProcessed', () => {
    it('returns false when zero rows match id, PENDING status, and claimToken', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 0 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const updated = await sut.markAsProcessed('missing-id', 0);

      expect(updated).toBe(false);
      expect(qb.where).toHaveBeenCalledWith(
        'id = :id AND status = :status AND "retryCount" = :claimToken',
        { id: 'missing-id', status: InboxStatus.PENDING, claimToken: 0 },
      );
    });

    it('marks entity processed conditionally and propagates tx repository when provided', async () => {
      const entity = createEntity({ retryCount: 2, lastError: 'transient' });
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 1 }),
      };
      const txRepo = {
        createQueryBuilder: vi.fn().mockReturnValue(qb),
      };
      const tx = { getRepository: vi.fn().mockReturnValue(txRepo) };

      const updated = await sut.markAsProcessed(entity.id, 2, tx);

      expect(updated).toBe(true);
      expect(tx.getRepository).toHaveBeenCalledWith(InboxEntity);
      expect(qb.update).toHaveBeenCalledWith(InboxEntity);
      expect(qb.set).toHaveBeenCalledWith({
        status: InboxStatus.PROCESSED,
        processedAt: expect.any(Function),
        lastError: null,
        updatedAt: expect.any(Function),
      });
      expect(qb.where).toHaveBeenCalledWith(
        'id = :id AND status = :status AND "retryCount" = :claimToken',
        { id: entity.id, status: InboxStatus.PENDING, claimToken: 2 },
      );
    });
  });

  describe('markAsFailed', () => {
    it('returns false when zero rows match id, PENDING status, and claimToken', async () => {
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 0 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const updated = await sut.markAsFailed('missing-id', 1, 'boom');

      expect(updated).toBe(false);
      expect(qb.where).toHaveBeenCalledWith(
        'id = :id AND status = :status AND "retryCount" = :claimToken',
        { id: 'missing-id', status: InboxStatus.PENDING, claimToken: 1 },
      );
    });

    it('marks entity failed, increments retryCount, and returns true when fenced token matches', async () => {
      const entity = createEntity({ retryCount: 0 });
      const qb = {
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({ affected: 1 }),
      };
      repo.createQueryBuilder.mockReturnValue(qb);

      const updated = await sut.markAsFailed(entity.id, 0, 'handler failed');

      expect(updated).toBe(true);
      expect(qb.update).toHaveBeenCalledWith(InboxEntity);
      const setPayload = qb.set.mock.calls[0][0];
      expect(setPayload.status).toBe(InboxStatus.FAILED);
      expect(setPayload.retryCount()).toBe('"retryCount" + 1');
      expect(setPayload.lastError).toBe('handler failed');
      expect(qb.where).toHaveBeenCalledWith(
        'id = :id AND status = :status AND "retryCount" = :claimToken',
        { id: entity.id, status: InboxStatus.PENDING, claimToken: 0 },
      );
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

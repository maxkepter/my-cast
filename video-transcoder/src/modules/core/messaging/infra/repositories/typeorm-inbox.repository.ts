import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  InboxClaimOptions,
  InboxClaimResult,
  InboxLeaseClaimOptions,
  InboxLeaseClaimResult,
  InboxRepository,
} from '../../domain/repositories/inbox.repository.interface';
import { InboxEntity } from '../../domain/entities/inbox.entity';
import { InboxStatus } from '../../domain/enums/inbox-status.enum';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';

/** TypeORM-backed implementation of {@link InboxRepository} supporting generation-fenced and lease-fenced inbox execution. */
@Injectable()
export class TypeOrmInboxRepository implements InboxRepository {
  constructor(
    @InjectRepository(InboxEntity)
    private readonly repository: Repository<InboxEntity>,
  ) {}

  private getRepo(tx?: unknown): Repository<InboxEntity> {
    if (tx instanceof EntityManager) {
      return tx.getRepository(InboxEntity);
    }
    if (
      typeof tx === 'object' &&
      tx !== null &&
      'getRepository' in tx &&
      typeof (tx as { getRepository: unknown }).getRepository === 'function'
    ) {
      return (
        tx as {
          getRepository: (
            entity: typeof InboxEntity,
          ) => Repository<InboxEntity>;
        }
      ).getRepository(InboxEntity);
    }
    return this.repository;
  }

  async claimForExecution(
    req: InboxCreateReq,
    options: Required<InboxClaimOptions>,
    tx?: unknown,
  ): Promise<InboxClaimResult> {
    const repo = this.getRepo(tx);
    const insert = await repo
      .createQueryBuilder()
      .insert()
      .into(InboxEntity)
      .values(InboxEntity.create(req))
      .orIgnore()
      .returning('*')
      .execute();

    let entity = insert.raw?.[0] as InboxEntity | undefined;

    if (!entity) {
      const result = await repo
        .createQueryBuilder()
        .update(InboxEntity)
        .set({
          status: InboxStatus.PENDING,
          retryCount: () =>
            `CASE WHEN status = '${InboxStatus.PENDING}' THEN "retryCount" + 1 ELSE "retryCount" END`,
          lastError: null,
          updatedAt: () => 'now()',
        })
        .where('"eventId" = :eventId AND consumer = :consumer', {
          eventId: req.eventId,
          consumer: req.consumer,
        })
        .andWhere('"retryCount" < :maxRetries', {
          maxRetries: options.maxRetries,
        })
        .andWhere(
          '(status = :failed OR (status = :pending AND "lockedUntil" IS NULL AND "updatedAt" <= now() - (:stalePendingSeconds * interval \'1 second\'))) ',
          {
            failed: InboxStatus.FAILED,
            pending: InboxStatus.PENDING,
            stalePendingSeconds: options.stalePendingSeconds,
          },
        )
        .returning('*')
        .execute();

      entity = result.raw?.[0] as InboxEntity | undefined;

      if (entity)
        return {
          status: 'CLAIMED',
          record: InboxRes.of(entity),
          claimToken: entity.retryCount,
        };

      const current = await repo
        .createQueryBuilder('inbox')
        .addSelect(
          `(inbox."updatedAt" > now() - (:stalePendingSeconds * interval '1 second'))`,
          'active',
        )
        .where('inbox."eventId" = :eventId AND inbox.consumer = :consumer', {
          eventId: req.eventId,
          consumer: req.consumer,
          stalePendingSeconds: options.stalePendingSeconds,
        })
        .getRawAndEntities();

      const row = current.entities[0];
      if (!row) return { status: 'BUSY' };

      if (row.status === InboxStatus.PROCESSED) return { status: 'PROCESSED' };

      if (row.status === InboxStatus.PENDING && current.raw[0]?.active)
        return { status: 'BUSY' };

      return row.retryCount >= options.maxRetries
        ? { status: 'EXHAUSTED', record: InboxRes.of(row) }
        : { status: 'BUSY' };
    }

    return {
      status: 'CLAIMED',
      record: InboxRes.of(entity),
      claimToken: entity.retryCount,
    };
  }

  async tryInsert(req: InboxCreateReq, tx?: unknown): Promise<boolean> {
    const repo = this.getRepo(tx);
    const result = await repo
      .createQueryBuilder()
      .insert()
      .into(InboxEntity)
      .values(InboxEntity.create(req))
      .orIgnore()
      .execute();

    return (result.identifiers?.filter(Boolean).length ?? 0) > 0;
  }

  async findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null> {
    const entity = await this.repository.findOne({
      where: { eventId, consumer },
    });
    return entity ? InboxRes.of(entity) : null;
  }

  async markAsProcessed(
    id: string,
    claimToken: number,
    tx?: unknown,
  ): Promise<boolean> {
    const result = await this.getRepo(tx)
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.PROCESSED,
        processedAt: () => 'now()',
        lastError: null,
        updatedAt: () => 'now()',
      })
      .where('id = :id AND status = :status AND "retryCount" = :claimToken', {
        id,
        status: InboxStatus.PENDING,
        claimToken,
      })
      .execute();
    return result.affected === 1;
  }

  async markAsFailed(
    id: string,
    claimToken: number,
    error: string,
    tx?: unknown,
  ): Promise<boolean> {
    const result = await this.getRepo(tx)
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.FAILED,
        retryCount: () => '"retryCount" + 1',
        lastError: error,
        updatedAt: () => 'now()',
      })
      .where('id = :id AND status = :status AND "retryCount" = :claimToken', {
        id,
        status: InboxStatus.PENDING,
        claimToken,
      })
      .execute();
    return result.affected === 1;
  }

  async deleteProcessedBefore(before: Date): Promise<number> {
    const result = await this.repository
      .createQueryBuilder()
      .delete()
      .from(InboxEntity)
      .where('status = :status', { status: InboxStatus.PROCESSED })
      .andWhere('processedAt < :before', { before })
      .execute();

    return result.affected ?? 0;
  }

  async claimWithLease(
    req: InboxCreateReq,
    options: Required<InboxLeaseClaimOptions>,
  ): Promise<InboxLeaseClaimResult> {
    const id = randomUUID();
    const ttl = Math.max(1, Math.floor(options.leaseTtlSeconds));
    const max = options.maxRetries;
    const inserted = await this.repository
      .createQueryBuilder()
      .insert()
      .into(InboxEntity)
      .values({
        ...InboxEntity.create(req),
        attemptId: id,
        lockedUntil: () => `now() + (${ttl} * interval '1 second')`,
      })
      .orIgnore()
      .returning('*')
      .execute();
    if (inserted.raw?.[0])
      return {
        status: 'CLAIMED_NEW',
        inboxId: inserted.raw[0].id,
        attemptId: id,
        retryCount: 0,
        lockedUntil: inserted.raw[0].lockedUntil,
      };
    const row = await this.repository.findOne({
      where: { eventId: req.eventId, consumer: req.consumer },
    });
    if (!row) throw new Error('Inbox claim row disappeared');
    if (row.status === InboxStatus.PROCESSED)
      return { status: 'PROCESSED', retryCount: row.retryCount };
    if (row.retryCount < max) {
      const reclaimed = await this.repository
        .createQueryBuilder()
        .update(InboxEntity)
        .set({
          status: InboxStatus.PENDING,
          attemptId: id,
          lockedUntil: () => `now() + (${ttl} * interval '1 second')`,
          retryCount: () => '"retryCount" + 1',
        })
        .where(
          '"eventId" = :eventId AND consumer = :consumer AND "retryCount" < :max AND (status = :failed OR (status = :pending AND ("lockedUntil" IS NULL OR "lockedUntil" <= now())))',
          {
            eventId: req.eventId,
            consumer: req.consumer,
            max,
            failed: InboxStatus.FAILED,
            pending: InboxStatus.PENDING,
          },
        )
        .returning('*')
        .execute();
      if (reclaimed.raw?.[0])
        return {
          status: 'CLAIMED_RETRY',
          inboxId: row.id,
          attemptId: id,
          retryCount: reclaimed.raw[0].retryCount,
          lockedUntil: reclaimed.raw[0].lockedUntil,
        };
    }
    // Single conditional update: active leases cannot be exhausted and concurrent winners are observed on reread.
    await this.repository
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.FAILED,
        lastError: 'maximum retries exceeded',
        lockedUntil: null,
        attemptId: null,
      })
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND status != :processed AND "retryCount" >= :max AND (status = :failed OR (status = :pending AND ("lockedUntil" IS NULL OR "lockedUntil" <= now())))',
        {
          eventId: req.eventId,
          consumer: req.consumer,
          processed: InboxStatus.PROCESSED,
          max,
          failed: InboxStatus.FAILED,
          pending: InboxStatus.PENDING,
        },
      )
      .execute();
    const current = await this.repository.findOne({
      where: { eventId: req.eventId, consumer: req.consumer },
    });
    if (!current) throw new Error('Inbox claim row disappeared');
    if (current.status === InboxStatus.PROCESSED)
      return { status: 'PROCESSED', retryCount: current.retryCount };
    if (current.status === InboxStatus.PENDING)
      return {
        status: 'BUSY_ACTIVE_LEASE',
        retryCount: current.retryCount,
        lockedUntil: current.lockedUntil,
      };
    if (current.status === InboxStatus.FAILED && current.retryCount >= max)
      return { status: 'EXHAUSTED', retryCount: current.retryCount };
    return {
      status: 'BUSY_ACTIVE_LEASE',
      retryCount: current.retryCount,
      lockedUntil: current.lockedUntil,
    };
  }

  async renewLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const r = await this.repository
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        lockedUntil: () =>
          `now() + (${Math.max(1, Math.floor(ttlSeconds))} * interval '1 second')`,
      })
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = :status AND "lockedUntil" > now()',
        { eventId, consumer, attemptId, status: InboxStatus.PENDING },
      )
      .execute();
    return r.affected === 1;
  }

  async verifyAttempt(
    eventId: string,
    consumer: string,
    attemptId: string,
  ): Promise<boolean> {
    return !!(await this.repository
      .createQueryBuilder()
      .select('1')
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = :status AND "lockedUntil" > now()',
        { eventId, consumer, attemptId, status: InboxStatus.PENDING },
      )
      .getRawOne());
  }

  async markFailedReleaseLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    error: string,
  ): Promise<boolean> {
    const r = await this.repository
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.FAILED,
        lastError: error,
        lockedUntil: null,
        attemptId: null,
        updatedAt: () => 'now()',
      })
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = :status',
        { eventId, consumer, attemptId, status: InboxStatus.PENDING },
      )
      .execute();
    return r.affected === 1;
  }

  async markExhausted(
    eventId: string,
    consumer: string,
    error: string,
    attemptId?: string,
    maxRetries = 7,
  ): Promise<boolean> {
    const qb = this.repository
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.FAILED,
        lastError: error,
        lockedUntil: null,
        attemptId: null,
        updatedAt: () => 'now()',
      })
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND status != :processed',
        { eventId, consumer, processed: InboxStatus.PROCESSED },
      );
    if (attemptId)
      qb.andWhere('"attemptId" = :attemptId AND status = :pending', {
        attemptId,
        pending: InboxStatus.PENDING,
      });
    else
      qb.andWhere(
        '"retryCount" >= :max AND (status = :failed OR (status = :pending AND ("lockedUntil" IS NULL OR "lockedUntil" <= now())))',
        {
          max: maxRetries,
          failed: InboxStatus.FAILED,
          pending: InboxStatus.PENDING,
        },
      );
    const result = await qb.execute();
    return result.affected === 1;
  }
}

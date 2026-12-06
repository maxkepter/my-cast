import { randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { InboxRepository } from '../../domain/repositories/inbox.repository.interface';
import { InboxEntity } from '../../domain/entities/inbox.entity';
import { InboxStatus } from '../../domain/enums/inbox-status.enum';
import { InboxLeaseLostException } from '../../domain/exceptions/inbox-lease.exception';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';

@Injectable()
export class TypeOrmInboxRepository implements InboxRepository {
  constructor(
    @InjectRepository(InboxEntity)
    private readonly repository: Repository<InboxEntity>,
  ) {}
  private getRepo(tx?: unknown): Repository<InboxEntity> {
    if (tx instanceof EntityManager) return tx.getRepository(InboxEntity);
    if (
      tx &&
      typeof tx === 'object' &&
      'getRepository' in tx &&
      typeof tx.getRepository === 'function'
    )
      return (tx as EntityManager).getRepository(InboxEntity);
    return this.repository;
  }
  async tryInsert(req: InboxCreateReq, tx?: unknown): Promise<boolean> {
    const result = await this.getRepo(tx)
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
    const row = await this.repository.findOne({ where: { eventId, consumer } });
    return row ? InboxRes.of(row) : null;
  }
  async claimWithLease(
    req: InboxCreateReq,
    options: { leaseTtlSeconds: number; maxRetries: number },
  ) {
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
        status: 'CLAIMED_NEW' as const,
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
      return { status: 'PROCESSED' as const, retryCount: row.retryCount };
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
          status: 'CLAIMED_RETRY' as const,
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
      return { status: 'PROCESSED' as const, retryCount: current.retryCount };
    if (current.status === InboxStatus.PENDING)
      return {
        status: 'BUSY_ACTIVE_LEASE' as const,
        retryCount: current.retryCount,
        lockedUntil: current.lockedUntil,
      };
    if (current.status === InboxStatus.FAILED && current.retryCount >= max)
      return { status: 'EXHAUSTED' as const, retryCount: current.retryCount };
    return {
      status: 'BUSY_ACTIVE_LEASE' as const,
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
      })
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = :status AND "lockedUntil" > now()',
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
  ): Promise<void> {
    const qb = this.repository
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.FAILED,
        lastError: error,
        lockedUntil: null,
        attemptId: null,
      })
      .where(
        '"eventId" = :eventId AND consumer = :consumer AND status != :processed',
        { eventId, consumer, processed: InboxStatus.PROCESSED },
      );
    if (attemptId)
      qb.andWhere(
        '"attemptId" = :attemptId AND status = :pending AND "lockedUntil" > now()',
        { attemptId, pending: InboxStatus.PENDING },
      );
    else
      qb.andWhere(
        '"retryCount" >= :max AND (status = :failed OR (status = :pending AND ("lockedUntil" IS NULL OR "lockedUntil" <= now())))',
        {
          max: maxRetries,
          failed: InboxStatus.FAILED,
          pending: InboxStatus.PENDING,
        },
      );
    await qb.execute();
  }
  private legacyFence(attemptId?: string): string {
    return attemptId
      ? '"attemptId" = :attemptId AND "lockedUntil" > now()'
      : '"attemptId" IS NULL AND "lockedUntil" IS NULL AND "retryCount" = 0';
  }
  async markAsProcessed(
    id: string,
    tx?: unknown,
    attemptId?: string,
  ): Promise<void> {
    const result = await this.getRepo(tx)
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.PROCESSED,
        processedAt: () => 'now()',
        lastError: null,
        lockedUntil: null,
      })
      .where(
        `id = :id AND status = :status AND ${this.legacyFence(attemptId)}`,
        { id, status: InboxStatus.PENDING, attemptId },
      )
      .execute();
    if (attemptId && result.affected !== 1)
      throw new InboxLeaseLostException(id, 'unknown');
  }
  async markAsFailed(
    id: string,
    error: string,
    attemptId?: string,
  ): Promise<void> {
    const result = await this.repository
      .createQueryBuilder()
      .update(InboxEntity)
      .set({
        status: InboxStatus.FAILED,
        lastError: error,
        lockedUntil: null,
        retryCount: () => '"retryCount" + 1',
      })
      .where(
        `id = :id AND status = :status AND ${this.legacyFence(attemptId)}`,
        { id, status: InboxStatus.PENDING, attemptId },
      )
      .execute();
    if (attemptId && result.affected !== 1)
      throw new InboxLeaseLostException(id, 'unknown');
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
}

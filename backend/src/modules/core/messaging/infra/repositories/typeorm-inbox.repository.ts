import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import {
  InboxClaimOptions,
  InboxClaimResult,
  InboxRepository,
} from '../../domain/repositories/inbox.repository.interface';
import { InboxEntity } from '../../domain/entities/inbox.entity';
import { InboxStatus } from '../../domain/enums/inbox-status.enum';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';

/** TypeORM-backed implementation of {@link InboxRepository} with idempotent insert and optional transaction support. */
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
          '(status = :failed OR (status = :pending AND "updatedAt" <= now() - (:stalePendingSeconds * interval \'1 second\'))) ',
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
}

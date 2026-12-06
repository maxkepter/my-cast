import { Inject, Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Handler } from '../../../../../common/application/handler';
import { InboxLeaseLostException } from '../../domain/exceptions/inbox-lease.exception';
import {
  INBOX_REPOSITORY,
  InboxRepository,
} from '../../domain/repositories/inbox.repository.interface';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';
import {
  AtomicInboxOutboxCompleteParams,
  AtomicInboxOutboxFailParams,
  InboxLeaseClaimOptions,
  InboxServiceContract,
} from './inbox';
import { OUTBOX_SERVICE, OutboxServiceContract } from '../outbox/outbox';

@Injectable()
export class InboxService implements InboxServiceContract {
  constructor(
    @Inject(INBOX_REPOSITORY) private readonly inboxRepository: InboxRepository,
    @Optional() private readonly dataSource?: DataSource,
    @Optional()
    @Inject(OUTBOX_SERVICE)
    private readonly outbox?: OutboxServiceContract,
  ) {}
  claimWithLease(req: InboxCreateReq, options: InboxLeaseClaimOptions = {}) {
    return this.inboxRepository.claimWithLease(req, {
      leaseTtlSeconds: options.leaseTtlSeconds ?? 120,
      maxRetries: options.maxRetries ?? 7,
    });
  }
  renewLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    ttlSeconds = 120,
  ) {
    return this.inboxRepository.renewLease(
      eventId,
      consumer,
      attemptId,
      ttlSeconds,
    );
  }
  verifyAttempt(eventId: string, consumer: string, attemptId: string) {
    return this.inboxRepository.verifyAttempt(eventId, consumer, attemptId);
  }
  markFailedReleaseLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    error: string,
  ) {
    return this.inboxRepository.markFailedReleaseLease(
      eventId,
      consumer,
      attemptId,
      error,
    );
  }
  markExhausted(
    eventId: string,
    consumer: string,
    error: string,
    attemptId?: string,
  ) {
    return this.inboxRepository.markExhausted(
      eventId,
      consumer,
      error,
      attemptId,
    );
  }
  private async fencedOutbox(
    params: AtomicInboxOutboxCompleteParams | AtomicInboxOutboxFailParams,
    failed: boolean,
  ) {
    if (!this.dataSource || !this.outbox)
      throw new Error('Lease outbox dependencies unavailable');
    try {
      return await this.dataSource.transaction(async (manager) => {
        const result = await manager
          .createQueryBuilder()
          .update('inbox_messages')
          .set(
            failed
              ? {
                  status: 'FAILED',
                  lastError: (params as AtomicInboxOutboxFailParams).error,
                  lockedUntil: null,
                }
              : {
                  status: 'PROCESSED',
                  processedAt: () => 'now()',
                  lockedUntil: null,
                },
          )
          .where(
            '"eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = :pending AND "lockedUntil" > now()',
            {
              eventId: params.eventId,
              consumer: params.consumer,
              attemptId: params.attemptId,
              pending: 'PENDING',
            },
          )
          .execute();
        if (result.affected !== 1)
          throw new InboxLeaseLostException(params.eventId, params.consumer);
        await this.outbox!.publishMany(params.events, manager);
        return true;
      });
    } catch (error) {
      if (error instanceof InboxLeaseLostException) return false;
      throw error;
    }
  }
  completeWithOutbox(params: AtomicInboxOutboxCompleteParams) {
    return this.fencedOutbox(params, false);
  }
  failTerminalWithOutbox(params: AtomicInboxOutboxFailParams) {
    return this.fencedOutbox(params, true);
  }
  tryInsert(req: InboxCreateReq, tx?: unknown) {
    return this.inboxRepository.tryInsert(req, tx);
  }
  findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null> {
    return this.inboxRepository.findByEventAndConsumer(eventId, consumer);
  }
  markAsProcessed(id: string, tx?: unknown, attemptId?: string) {
    return attemptId
      ? this.inboxRepository.markAsProcessed(id, tx, attemptId)
      : this.inboxRepository.markAsProcessed(id, tx);
  }
  markAsFailed(id: string, error: string, attemptId?: string) {
    return attemptId
      ? this.inboxRepository.markAsFailed(id, error, attemptId)
      : this.inboxRepository.markAsFailed(id, error);
  }
  deleteProcessedBefore(before: Date) {
    return this.inboxRepository.deleteProcessedBefore(before);
  }
  async executeOnce<T>(
    req: InboxCreateReq,
    data: T,
    handler: Handler<T>,
    tx?: unknown,
  ): Promise<boolean> {
    if (!(await this.inboxRepository.tryInsert(req, tx))) return false;
    const record = await this.inboxRepository.findByEventAndConsumer(
      req.eventId,
      req.consumer,
    );
    if (!record)
      throw new Error(
        `Inbox record not found after insert for event "${req.eventId}" and consumer "${req.consumer}"`,
      );
    try {
      await handler.handle(data);
      await this.inboxRepository.markAsProcessed(record.id, tx);
      return true;
    } catch (error) {
      await this.inboxRepository.markAsFailed(
        record.id,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  }
}

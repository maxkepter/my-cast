import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InboxBusyException,
  InboxMaxRetriesExceededException,
  InboxOwnershipLostException,
} from '../../domain/exceptions/inbox.exception';
import type { InboxClaimOptions } from '../../domain/repositories/inbox.repository.interface';
import { Handler } from '../../../../../common/application/handler';
import {
  INBOX_REPOSITORY,
  InboxRepository,
} from '../../domain/repositories/inbox.repository.interface';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';
import { InboxServiceContract } from './inbox';

/** Public facade for idempotent inbox deduplication and single-execution handling. */
@Injectable()
export class InboxService implements InboxServiceContract {
  constructor(
    @Inject(INBOX_REPOSITORY)
    private readonly inboxRepository: InboxRepository,
    @Optional() private readonly config?: ConfigService,
  ) {}

  claimForExecution(
    req: InboxCreateReq,
    options: InboxClaimOptions = {},
    tx?: unknown,
  ) {
    const retries = Number(
      options.maxRetries ?? this.config?.get('MAX_INBOX_RETRIES') ?? 3,
    );
    const seconds = Number(
      options.stalePendingSeconds ??
        this.config?.get('INBOX_PENDING_STALE_SECONDS') ??
        120,
    );
    return this.inboxRepository.claimForExecution(
      req,
      {
        maxRetries: Number.isFinite(retries)
          ? Math.min(5, Math.max(3, Math.floor(retries)))
          : 3,
        stalePendingSeconds:
          Number.isFinite(seconds) && seconds > 0 ? seconds : 120,
      },
      tx,
    );
  }

  tryInsert(req: InboxCreateReq, tx?: unknown): Promise<boolean> {
    return this.inboxRepository.tryInsert(req, tx);
  }

  findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null> {
    return this.inboxRepository.findByEventAndConsumer(eventId, consumer);
  }

  markAsProcessed(
    id: string,
    claimToken: number,
    tx?: unknown,
  ): Promise<boolean> {
    return this.inboxRepository.markAsProcessed(id, claimToken, tx);
  }

  markAsFailed(
    id: string,
    claimToken: number,
    error: string,
    tx?: unknown,
  ): Promise<boolean> {
    return this.inboxRepository.markAsFailed(id, claimToken, error, tx);
  }

  deleteProcessedBefore(before: Date): Promise<number> {
    return this.inboxRepository.deleteProcessedBefore(before);
  }

  async executeOnce<T>(
    req: InboxCreateReq,
    data: T,
    handler: Handler<T>,
    tx?: unknown,
  ): Promise<boolean> {
    const claim = await this.claimForExecution(req, {}, tx);
    if (claim.status !== 'CLAIMED') {
      if (claim.status === 'PROCESSED') return false;
      if (claim.status === 'BUSY') {
        throw new InboxBusyException(req.eventId, req.consumer);
      }
      const error = new InboxMaxRetriesExceededException(
        req.eventId,
        req.consumer,
        claim.record?.retryCount ?? 0,
      );
      Logger.error(error.message, InboxService.name);
      if (req.transport === 'rabbitmq') throw error;
      return false;
    }
    const { record, claimToken } = claim;
    try {
      await handler.handle(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        !(await this.inboxRepository.markAsFailed(
          record.id,
          claimToken,
          message,
          tx,
        ))
      ) {
        const lost = new InboxOwnershipLostException(req.eventId, req.consumer);
        Object.assign(lost, { cause: error });
        throw lost;
      }
      throw error;
    }
    if (
      !(await this.inboxRepository.markAsProcessed(record.id, claimToken, tx))
    ) {
      throw new InboxOwnershipLostException(req.eventId, req.consumer);
    }
    return true;
  }
}

import { Handler } from '../../../../../common/application/handler';
import { DomainEvent } from '../../../../../common/domain/domain-event';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';
import type {
  InboxClaimOptions,
  InboxClaimResult,
  InboxClaimStatus,
  InboxLeaseClaimOptions,
  InboxLeaseClaimResult,
  InboxLeaseClaimStatus,
} from '../../domain/repositories/inbox.repository.interface';

export type {
  InboxClaimOptions,
  InboxClaimResult,
  InboxClaimStatus,
  InboxLeaseClaimOptions,
  InboxLeaseClaimResult,
  InboxLeaseClaimStatus,
};

export const INBOX_SERVICE = Symbol('INBOX_SERVICE');

export interface AtomicInboxOutboxCompleteParams {
  eventId: string;
  consumer: string;
  attemptId: string;
  events: DomainEvent[];
}

export interface AtomicInboxOutboxFailParams extends AtomicInboxOutboxCompleteParams {
  error: string;
}

export interface InboxServiceContract {
  claimForExecution(
    req: InboxCreateReq,
    options?: InboxClaimOptions,
    tx?: unknown,
  ): Promise<InboxClaimResult>;

  tryInsert(req: InboxCreateReq, tx?: unknown): Promise<boolean>;

  findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null>;

  markAsProcessed(
    id: string,
    claimToken: number,
    tx?: unknown,
  ): Promise<boolean>;

  markAsFailed(
    id: string,
    claimToken: number,
    error: string,
    tx?: unknown,
  ): Promise<boolean>;

  deleteProcessedBefore(before: Date): Promise<number>;

  executeOnce<T>(
    req: InboxCreateReq,
    data: T,
    handler: Handler<T>,
    tx?: unknown,
  ): Promise<boolean>;

  claimWithLease(
    req: InboxCreateReq,
    options?: InboxLeaseClaimOptions,
  ): Promise<InboxLeaseClaimResult>;

  renewLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    ttlSeconds?: number,
  ): Promise<boolean>;

  verifyAttempt(
    eventId: string,
    consumer: string,
    attemptId: string,
  ): Promise<boolean>;

  markFailedReleaseLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    error: string,
  ): Promise<boolean>;

  markExhausted(
    eventId: string,
    consumer: string,
    error: string,
    attemptId?: string,
  ): Promise<boolean>;

  completeWithOutbox(params: AtomicInboxOutboxCompleteParams): Promise<boolean>;

  failTerminalWithOutbox(params: AtomicInboxOutboxFailParams): Promise<boolean>;
}

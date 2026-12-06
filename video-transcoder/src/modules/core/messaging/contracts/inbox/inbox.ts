import { Handler } from '../../../../../common/application/handler';
import { DomainEvent } from '../../../../../common/domain/domain-event';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';

export const INBOX_SERVICE = Symbol('INBOX_SERVICE');

export interface InboxLeaseClaimOptions {
  leaseTtlSeconds?: number;
  maxRetries?: number;
}
export interface InboxLeaseClaimResult {
  status:
    | 'CLAIMED_NEW'
    | 'PROCESSED'
    | 'BUSY_ACTIVE_LEASE'
    | 'CLAIMED_RETRY'
    | 'EXHAUSTED';
  inboxId?: string;
  attemptId?: string;
  retryCount: number;
  lockedUntil?: Date | null;
}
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
  tryInsert(req: InboxCreateReq, tx?: unknown): Promise<boolean>;

  findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null>;

  markAsProcessed(id: string, tx?: unknown, attemptId?: string): Promise<void>;

  markAsFailed(id: string, error: string, attemptId?: string): Promise<void>;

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
  ): Promise<void>;
  completeWithOutbox(params: AtomicInboxOutboxCompleteParams): Promise<boolean>;
  failTerminalWithOutbox(params: AtomicInboxOutboxFailParams): Promise<boolean>;
}

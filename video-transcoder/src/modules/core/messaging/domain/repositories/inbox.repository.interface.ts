import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';

export const INBOX_REPOSITORY = Symbol('INBOX_REPOSITORY');

export interface InboxRepository {
  tryInsert(req: InboxCreateReq, tx?: unknown): Promise<boolean>;

  findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null>;

  markAsProcessed(id: string, tx?: unknown, attemptId?: string): Promise<void>;
  markAsFailed(id: string, error: string, attemptId?: string): Promise<void>;
  deleteProcessedBefore(before: Date): Promise<number>;
  claimWithLease(
    req: InboxCreateReq,
    options: { leaseTtlSeconds: number; maxRetries: number },
  ): Promise<import('../../contracts/inbox/inbox').InboxLeaseClaimResult>;
  renewLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    ttlSeconds: number,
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
    maxRetries?: number,
  ): Promise<void>;
}

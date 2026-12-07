import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';

export const INBOX_REPOSITORY = Symbol('INBOX_REPOSITORY');

export type InboxClaimStatus = 'CLAIMED' | 'PROCESSED' | 'BUSY' | 'EXHAUSTED';

export interface InboxClaimOptions {
  maxRetries?: number;
  stalePendingSeconds?: number;
}

export type InboxClaimResult =
  | { status: 'CLAIMED'; record: InboxRes; claimToken: number }
  | { status: 'PROCESSED' | 'BUSY' | 'EXHAUSTED'; record?: InboxRes };

export type InboxLeaseClaimStatus =
  | 'CLAIMED_NEW'
  | 'PROCESSED'
  | 'BUSY_ACTIVE_LEASE'
  | 'CLAIMED_RETRY'
  | 'EXHAUSTED';

export interface InboxLeaseClaimOptions {
  leaseTtlSeconds?: number;
  maxRetries?: number;
}

export interface InboxLeaseClaimResult {
  status: InboxLeaseClaimStatus;
  inboxId?: string;
  attemptId?: string;
  retryCount: number;
  lockedUntil?: Date | null;
}

export interface InboxRepository {
  claimForExecution(
    req: InboxCreateReq,
    options: Required<InboxClaimOptions>,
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

  claimWithLease(
    req: InboxCreateReq,
    options: Required<InboxLeaseClaimOptions>,
  ): Promise<InboxLeaseClaimResult>;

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
  ): Promise<boolean>;
}

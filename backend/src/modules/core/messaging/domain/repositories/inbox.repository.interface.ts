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
}

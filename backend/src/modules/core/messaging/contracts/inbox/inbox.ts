import { Handler } from '../../../../../common/application/handler';
import { InboxCreateReq } from '../../dtos/req.dto';
import { InboxRes } from '../../dtos/res.dto';
import type {
  InboxClaimOptions,
  InboxClaimResult,
  InboxClaimStatus,
} from '../../domain/repositories/inbox.repository.interface';

export type { InboxClaimOptions, InboxClaimResult, InboxClaimStatus };

export const INBOX_SERVICE = Symbol('INBOX_SERVICE');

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
}

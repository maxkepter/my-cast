import { TransportType } from '../contracts/topology-registry/topology-registry';
import type { InboxEntity } from '../domain/entities/inbox.entity';
import type { OutboxEntity } from '../domain/entities/outbox.entity';
import { InboxStatus } from '../domain/enums/inbox-status.enum';
import { OutboxStatus } from '../domain/enums/outbox-status.enum';

export class OutboxRes {
  id!: string;
  eventId!: string;
  eventType!: string;
  payload!: string;
  transport!: TransportType;
  destination!: string;
  status!: OutboxStatus;
  retryCount!: number;
  lastError?: string | null;
  processedAt?: Date | null;
  createdAt!: Date;
  updatedAt!: Date;

  static of(entity: OutboxEntity): OutboxRes {
    return {
      id: entity.id,
      eventId: entity.eventId,
      eventType: entity.eventType,
      payload: entity.payload,
      transport: entity.transport,
      destination: entity.destination,
      status: entity.status,
      retryCount: entity.retryCount,
      lastError: entity.lastError ?? null,
      processedAt: entity.processedAt ?? null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}

export class InboxRes {
  id!: string;
  eventId!: string;
  consumer!: string;
  eventType!: string;
  payload!: string;
  transport!: TransportType;
  source!: string;
  status!: InboxStatus;
  retryCount!: number;
  attemptId?: string | null;
  lockedUntil?: Date | null;
  lastError?: string | null;
  processedAt?: Date | null;
  createdAt!: Date;
  updatedAt!: Date;

  static of(entity: InboxEntity): InboxRes {
    return {
      id: entity.id,
      eventId: entity.eventId,
      consumer: entity.consumer,
      eventType: entity.eventType,
      payload: entity.payload,
      transport: entity.transport,
      source: entity.source,
      status: entity.status,
      retryCount: entity.retryCount,
      attemptId: entity.attemptId ?? null,
      lockedUntil: entity.lockedUntil ?? null,
      lastError: entity.lastError ?? null,
      processedAt: entity.processedAt ?? null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}

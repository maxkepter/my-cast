import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { STORAGE_DELETE_QUEUE_ARGUMENTS } from '../messaging/storage-messaging.topology';
import { InvalidStorageInputException } from '../../domain/exceptions';
import {
  INBOX_SERVICE,
  InboxServiceContract,
  TransportType,
} from '../../../messaging';
import { DeleteStorageEvent } from '../../domain/events/delete-storage.event';
import { DeleteStorageHandler } from '../../application/handlers/delete-storage.handler';

@Injectable()
export class StorageListener {
  private readonly logger = new Logger(StorageListener.name);

  constructor(
    private readonly deleteStorageHandler: DeleteStorageHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RabbitSubscribe({
    exchange: 'storage.events',
    routingKey: DeleteStorageEvent.EVENT_NAME,
    queue: 'storage.delete.queue',
    queueOptions: { durable: true, arguments: STORAGE_DELETE_QUEUE_ARGUMENTS },
  })
  async handleDeleteStorage(
    event: DeleteStorageEvent | Record<string, unknown> | string,
  ): Promise<void | Nack> {
    let raw: Record<string, unknown>;
    try {
      raw = this.parsePayload(event);
      const keys = raw.storageIds ?? raw.keys;
      if (
        !Array.isArray(keys) ||
        keys.some((key) => typeof key !== 'string' || !key)
      )
        return new Nack(false);
    } catch {
      return new Nack(false);
    }
    try {
      const serializedPayload =
        typeof event === 'string' ? event : JSON.stringify(raw);
      const eventId = this.extractEventId(raw, serializedPayload);

      const payload = Object.assign(
        Object.create(DeleteStorageEvent.prototype) as DeleteStorageEvent,
        raw,
        {
          id: eventId,
          occuredOn: raw.occuredOn
            ? new Date(raw.occuredOn as string | number | Date)
            : new Date(),
        },
      );

      await this.inboxService.executeOnce(
        {
          eventId,
          consumer: 'StorageListener.handleDeleteStorage',
          eventType: DeleteStorageEvent.EVENT_NAME,
          payload: serializedPayload,
          transport: TransportType.RABBITMQ,
          source: 'storage.events',
        },
        payload,
        this.deleteStorageHandler,
      );
    } catch (error) {
      const permanent = (value: unknown): boolean =>
        value instanceof InvalidStorageInputException ||
        (value instanceof AggregateError && value.errors.some(permanent)) ||
        (typeof value === 'object' &&
          value !== null &&
          'code' in value &&
          value.code === 'INBOX_MAX_RETRIES_EXCEEDED');
      this.logger.error('Storage deletion failed', error);
      return new Nack(!permanent(error));
    }
  }

  private parsePayload(
    event: DeleteStorageEvent | Record<string, unknown> | string,
  ): Record<string, unknown> {
    if (typeof event === 'string') {
      const parsed: unknown = JSON.parse(event);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid DeleteStorageEvent JSON payload');
      }
      return parsed as Record<string, unknown>;
    }
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw new Error('Invalid DeleteStorageEvent payload');
    }
    return event as unknown as Record<string, unknown>;
  }

  private extractEventId(
    raw: Record<string, unknown>,
    serializedPayload: string,
  ): string {
    if (typeof raw.id === 'string' && raw.id.trim().length > 0) {
      return raw.id;
    }
    const hex = createHash('sha256').update(serializedPayload).digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }
}

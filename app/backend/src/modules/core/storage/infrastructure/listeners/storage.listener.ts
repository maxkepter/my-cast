import { Inject, Injectable, Logger } from '@nestjs/common';
import { Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import {
  extractEventId,
  parseObjectPayload,
} from '../../../../../common/utils/event-payload.util';
import {
  STORAGE_DELETE_QUEUE,
  STORAGE_DELETE_QUEUE_ARGUMENTS,
  STORAGE_EVENTS_EXCHANGE,
} from '../messaging/storage-messaging.topology';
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
    exchange: STORAGE_EVENTS_EXCHANGE,
    routingKey: DeleteStorageEvent.EVENT_NAME,
    queue: STORAGE_DELETE_QUEUE,
    queueOptions: { durable: true, arguments: STORAGE_DELETE_QUEUE_ARGUMENTS },
  })
  async handleDeleteStorage(
    event: DeleteStorageEvent | Record<string, unknown> | string,
  ): Promise<void | Nack> {
    let raw: Record<string, unknown>;
    try {
      raw = parseObjectPayload(event, 'DeleteStorageEvent');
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
      const eventId = extractEventId(raw, serializedPayload);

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
          source: STORAGE_EVENTS_EXCHANGE,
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
}

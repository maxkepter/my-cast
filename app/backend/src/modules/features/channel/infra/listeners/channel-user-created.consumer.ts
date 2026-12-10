import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  extractEventId,
  parseObjectPayload,
} from '../../../../../common/utils/event-payload.util';
import {
  INBOX_SERVICE,
  InboxServiceContract,
  TransportType,
} from '../../../../core/messaging';
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { CreateDefaultChannelHandler } from '../../application/handlers/create-default-channel.handler';
import {
  CHANNEL_USER_CREATED_QUEUE,
  USER_EVENTS_EXCHANGE,
} from '../messaging/channel-messaging.topology';

@Injectable()
export class ChannelEventsConsumer {
  private readonly logger = new Logger(ChannelEventsConsumer.name);

  constructor(
    private readonly createDefaultChannelHandler: CreateDefaultChannelHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RabbitSubscribe({
    exchange: USER_EVENTS_EXCHANGE,
    routingKey: UserCreatedEvent.EVENT_NAME,
    queue: CHANNEL_USER_CREATED_QUEUE,
  })
  async handleUserCreated(rawPayload: unknown): Promise<void> {
    const raw = parseObjectPayload(rawPayload, UserCreatedEvent.EVENT_NAME);
    const serialized =
      typeof rawPayload === 'string' ? rawPayload : JSON.stringify(raw);
    const event = UserCreatedEvent.deserialize(serialized);
    const eventId = extractEventId(raw, serialized, {
      fallbackIds: [raw.userId],
      seedPrefix: UserCreatedEvent.EVENT_NAME,
    });

    const executed = await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'ChannelEventsConsumer.handleUserCreated',
        eventType: UserCreatedEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.RABBITMQ,
        source: USER_EVENTS_EXCHANGE,
      },
      event,
      this.createDefaultChannelHandler,
    );

    if (!executed) {
      this.logger.debug(
        `Skipped duplicate ${UserCreatedEvent.EVENT_NAME} eventId=${eventId}`,
      );
    }
  }
}

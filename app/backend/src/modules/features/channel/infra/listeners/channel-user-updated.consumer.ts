import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  extractEventId,
  parseObjectPayload,
} from '../../../../../common/utils/event-payload.util';
import {
  INBOX_SERVICE,
  InboxServiceContract,
  RedisStreamConsume,
  RedisStreamHandle,
  TransportType,
} from '../../../../core/messaging';
import { UserUpdatedEvent } from '../../../user/domain/events/user-updated.event';
import { SyncChannelAvatarHandler } from '../../application/handlers/sync-channel-avatar.handler';
import {
  CHANNEL_SERVICE_GROUP,
  CHANNEL_USER_UPDATED_CONSUMER,
} from '../messaging/channel-messaging.topology';

@Injectable()
@RedisStreamConsume({
  stream: UserUpdatedEvent.EVENT_NAME,
  group: CHANNEL_SERVICE_GROUP,
  consumerName: CHANNEL_USER_UPDATED_CONSUMER,
})
export class ChannelUserUpdatedConsumer {
  private readonly logger = new Logger(ChannelUserUpdatedConsumer.name);

  constructor(
    private readonly syncChannelAvatarHandler: SyncChannelAvatarHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RedisStreamHandle(UserUpdatedEvent.EVENT_NAME)
  async handleUserUpdated(rawPayload: unknown): Promise<void> {
    const raw = parseObjectPayload(rawPayload, UserUpdatedEvent.EVENT_NAME);
    const serialized =
      typeof rawPayload === 'string' ? rawPayload : JSON.stringify(raw);
    const event = UserUpdatedEvent.deserialize(serialized);
    const eventId = extractEventId(raw, serialized, {
      fallbackIds: [raw.userId],
      seedPrefix: UserUpdatedEvent.EVENT_NAME,
    });

    const executed = await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'ChannelUserUpdatedConsumer',
        eventType: UserUpdatedEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.REDIS_STREAM,
        source: UserUpdatedEvent.EVENT_NAME,
      },
      event,
      this.syncChannelAvatarHandler,
    );

    if (!executed) {
      this.logger.debug(
        `Skipped duplicate ${UserUpdatedEvent.EVENT_NAME} eventId=${eventId}`,
      );
    }
  }
}

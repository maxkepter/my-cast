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
import { ChannelAvatarUpdatedEvent } from '../../../channel/contracts/channel-events.contract';
import { SyncUserAvatarHandler } from '../../application/handlers/sync-user-avatar.handler';
import { USER_SERVICE_GROUP } from '../messaging/user-messaging.topology';

@Injectable()
@RedisStreamConsume({
  stream: ChannelAvatarUpdatedEvent.EVENT_NAME,
  group: USER_SERVICE_GROUP,
  consumerName: 'user-channel-avatar-consumer',
})
export class UserChannelAvatarConsumer {
  private readonly logger = new Logger(UserChannelAvatarConsumer.name);

  constructor(
    private readonly syncUserAvatarHandler: SyncUserAvatarHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RedisStreamHandle(ChannelAvatarUpdatedEvent.EVENT_NAME)
  async handleChannelAvatarUpdated(rawPayload: unknown): Promise<void> {
    const raw = parseObjectPayload(
      rawPayload,
      ChannelAvatarUpdatedEvent.EVENT_NAME,
    );
    const serialized =
      typeof rawPayload === 'string' ? rawPayload : JSON.stringify(raw);
    const event = ChannelAvatarUpdatedEvent.deserialize(serialized);
    const eventId = extractEventId(raw, serialized, {
      fallbackIds: [raw.channelId, raw.ownerId],
      seedPrefix: ChannelAvatarUpdatedEvent.EVENT_NAME,
    });

    const executed = await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'UserChannelAvatarConsumer',
        eventType: ChannelAvatarUpdatedEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.REDIS_STREAM,
        source: ChannelAvatarUpdatedEvent.EVENT_NAME,
      },
      event,
      this.syncUserAvatarHandler,
    );

    if (!executed) {
      this.logger.debug(
        `Skipped duplicate ${ChannelAvatarUpdatedEvent.EVENT_NAME} eventId=${eventId}`,
      );
    }
  }
}

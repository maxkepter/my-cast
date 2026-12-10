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
import { VideoDeletedEvent } from '../../../video/domain/events/video-deleted.event';
import { DecrementChannelVideoCountHandler } from '../../application/handlers/decrement-channel-video-count.handler';
import {
  CHANNEL_SERVICE_GROUP,
  CHANNEL_VIDEO_DELETED_CONSUMER,
} from '../messaging/channel-messaging.topology';

@Injectable()
@RedisStreamConsume({
  stream: VideoDeletedEvent.EVENT_NAME,
  group: CHANNEL_SERVICE_GROUP,
  consumerName: CHANNEL_VIDEO_DELETED_CONSUMER,
})
export class ChannelVideoDeletedConsumer {
  private readonly logger = new Logger(ChannelVideoDeletedConsumer.name);

  constructor(
    private readonly decrementChannelVideoCountHandler: DecrementChannelVideoCountHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RedisStreamHandle(VideoDeletedEvent.EVENT_NAME)
  async handleVideoDeleted(rawPayload: unknown): Promise<void> {
    const raw = parseObjectPayload(rawPayload, VideoDeletedEvent.EVENT_NAME);
    const serialized =
      typeof rawPayload === 'string' ? rawPayload : JSON.stringify(raw);
    const event = VideoDeletedEvent.deserialize(serialized);
    const eventId = extractEventId(raw, serialized, {
      fallbackIds: [raw.videoId],
      seedPrefix: VideoDeletedEvent.EVENT_NAME,
    });

    const executed = await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'ChannelVideoDeletedConsumer',
        eventType: VideoDeletedEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.REDIS_STREAM,
        source: VideoDeletedEvent.EVENT_NAME,
      },
      event,
      this.decrementChannelVideoCountHandler,
    );

    if (!executed) {
      this.logger.debug(
        `Skipped duplicate ${VideoDeletedEvent.EVENT_NAME} eventId=${eventId}`,
      );
    }
  }
}

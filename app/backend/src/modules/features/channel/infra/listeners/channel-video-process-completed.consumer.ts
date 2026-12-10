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
import { VideoProcessCompletedEvent } from '../../../video/domain/events/video-process-completed.event';
import { IncrementChannelVideoCountHandler } from '../../application/handlers/increment-channel-video-count.handler';
import {
  CHANNEL_SERVICE_GROUP,
  CHANNEL_VIDEO_COMPLETED_CONSUMER,
} from '../messaging/channel-messaging.topology';

@Injectable()
@RedisStreamConsume({
  stream: VideoProcessCompletedEvent.EVENT_NAME,
  group: CHANNEL_SERVICE_GROUP,
  consumerName: CHANNEL_VIDEO_COMPLETED_CONSUMER,
})
export class ChannelVideoProcessCompletedConsumer {
  private readonly logger = new Logger(
    ChannelVideoProcessCompletedConsumer.name,
  );

  constructor(
    private readonly incrementChannelVideoCountHandler: IncrementChannelVideoCountHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RedisStreamHandle(VideoProcessCompletedEvent.EVENT_NAME)
  async handleVideoProcessCompleted(rawPayload: unknown): Promise<void> {
    const raw = parseObjectPayload(
      rawPayload,
      VideoProcessCompletedEvent.EVENT_NAME,
    );
    const serialized =
      typeof rawPayload === 'string' ? rawPayload : JSON.stringify(raw);
    const event = VideoProcessCompletedEvent.deserialize(serialized);
    const eventId = extractEventId(raw, serialized, {
      fallbackIds: [raw.videoId],
      seedPrefix: VideoProcessCompletedEvent.EVENT_NAME,
    });

    const executed = await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'ChannelVideoProcessCompletedConsumer',
        eventType: VideoProcessCompletedEvent.EVENT_NAME,
        payload: serialized,
        transport: TransportType.REDIS_STREAM,
        source: VideoProcessCompletedEvent.EVENT_NAME,
      },
      event,
      this.incrementChannelVideoCountHandler,
    );

    if (!executed) {
      this.logger.debug(
        `Skipped duplicate ${VideoProcessCompletedEvent.EVENT_NAME} eventId=${eventId}`,
      );
    }
  }
}

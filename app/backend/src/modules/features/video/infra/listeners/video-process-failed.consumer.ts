import { Inject, Injectable, Logger } from '@nestjs/common';
import { extractEventId } from '../../../../../common/utils/event-payload.util';
import {
  INBOX_SERVICE,
  InboxServiceContract,
  RedisStreamConsume,
  RedisStreamHandle,
  TransportType,
} from '../../../../core/messaging';
import { VideoProcessFailedHandler } from '../../application/handlers/video-process-failed.handler';
import { VideoProcessFailureStage } from '../../domain/enums/video-process-failure-stage.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import {
  VIDEO_PROCESS_FAILED_CONSUMER,
  VIDEO_SERVICE_GROUP,
} from '../messaging/video-messaging.topology';

@Injectable()
@RedisStreamConsume({
  stream: VideoProcessFailedEvent.EVENT_NAME,
  group: VIDEO_SERVICE_GROUP,
  consumerName: VIDEO_PROCESS_FAILED_CONSUMER,
})
export class VideoProcessFailedConsumer {
  private readonly logger = new Logger(VideoProcessFailedConsumer.name);

  constructor(
    private readonly videoProcessFailedHandler: VideoProcessFailedHandler,
    @Inject(INBOX_SERVICE)
    private readonly inboxService: InboxServiceContract,
  ) {}

  @RedisStreamHandle(VideoProcessFailedEvent.EVENT_NAME)
  async handleVideoProcessFailed(
    rawPayload: Record<string, unknown>,
  ): Promise<void> {
    if (
      !rawPayload ||
      typeof rawPayload !== 'object' ||
      Array.isArray(rawPayload)
    ) {
      this.logger.warn(
        `Ignored malformed ${VideoProcessFailedEvent.EVENT_NAME} payload`,
      );
      return;
    }

    const videoId =
      typeof rawPayload.videoId === 'string' ? rawPayload.videoId.trim() : '';
    if (!videoId) {
      this.logger.warn(
        `Ignored ${VideoProcessFailedEvent.EVENT_NAME} message without videoId`,
      );
      return;
    }

    const serializedPayload = JSON.stringify(rawPayload);
    const eventId = extractEventId(rawPayload, serializedPayload);
    const reason =
      typeof rawPayload.reason === 'string' &&
      rawPayload.reason.trim().length > 0
        ? rawPayload.reason.trim()
        : 'Video processing failed';

    const stage = this.extractStage(rawPayload.stage);

    const event = Object.assign(
      Object.create(
        VideoProcessFailedEvent.prototype,
      ) as VideoProcessFailedEvent,
      rawPayload,
      {
        id: eventId,
        videoId,
        reason,
        stage,
        occuredOn: rawPayload.occuredOn
          ? new Date(rawPayload.occuredOn as string | number | Date)
          : rawPayload.occurredAt
            ? new Date(rawPayload.occurredAt as string | number | Date)
            : new Date(),
      },
    );

    await this.inboxService.executeOnce(
      {
        eventId,
        consumer: 'VideoProcessFailedConsumer',
        eventType: VideoProcessFailedEvent.EVENT_NAME,
        payload: serializedPayload,
        transport: TransportType.REDIS_STREAM,
        source: VideoProcessFailedEvent.EVENT_NAME,
      },
      event,
      this.videoProcessFailedHandler,
    );
  }

  private extractStage(
    rawStage: unknown,
  ): VideoProcessFailureStage | undefined {
    if (
      rawStage === VideoProcessFailureStage.TRANSCODE ||
      rawStage === VideoProcessFailureStage.UPLOAD ||
      rawStage === VideoProcessFailureStage.DLQ
    ) {
      return rawStage;
    }
    return undefined;
  }
}

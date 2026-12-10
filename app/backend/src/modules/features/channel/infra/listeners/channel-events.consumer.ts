import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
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
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { UserUpdatedEvent } from '../../../user/domain/events/user-updated.event';
import { VideoDeletedEvent } from '../../../video/domain/events/video-deleted.event';
import { VideoProcessCompletedEvent } from '../../../video/domain/events/video-process-completed.event';
import { CreateDefaultChannelHandler } from '../../application/handlers/create-default-channel.handler';
import { DecrementChannelVideoCountHandler } from '../../application/handlers/decrement-channel-video-count.handler';
import { IncrementChannelVideoCountHandler } from '../../application/handlers/increment-channel-video-count.handler';
import { SyncChannelAvatarHandler } from '../../application/handlers/sync-channel-avatar.handler';

const USER_EVENTS_EXCHANGE = 'user.events';
const CHANNEL_SERVICE_GROUP = 'channel-service-group';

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
    queue: 'channel.user-created.queue',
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

@Injectable()
@RedisStreamConsume({
  stream: UserUpdatedEvent.EVENT_NAME,
  group: CHANNEL_SERVICE_GROUP,
  consumerName: 'channel-user-updated-consumer',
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

@Injectable()
@RedisStreamConsume({
  stream: VideoProcessCompletedEvent.EVENT_NAME,
  group: CHANNEL_SERVICE_GROUP,
  consumerName: 'channel-video-completed-consumer',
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

@Injectable()
@RedisStreamConsume({
  stream: VideoDeletedEvent.EVENT_NAME,
  group: CHANNEL_SERVICE_GROUP,
  consumerName: 'channel-video-deleted-consumer',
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

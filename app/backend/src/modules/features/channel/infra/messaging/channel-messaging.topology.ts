import {
  ExchangeType,
  ModuleTopology,
  TransportType,
} from '../../../../core/messaging';
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { ChannelAvatarUpdatedEvent } from '../../domain/events/channel-avatar-updated.event';
import { ChannelCreatedEvent } from '../../domain/events/channel-created.event';
import { CreatorFollowedEvent } from '../../domain/events/creator-followed.event';
import { CreatorUnfollowedEvent } from '../../domain/events/creator-unfollowed.event';

export const USER_EVENTS_EXCHANGE = 'user.events';
export const CHANNEL_SERVICE_GROUP = 'channel-service-group';
export const CHANNEL_USER_CREATED_QUEUE = 'channel.user-created.queue';
export const CHANNEL_USER_UPDATED_CONSUMER = 'channel-user-updated-consumer';
export const CHANNEL_VIDEO_COMPLETED_CONSUMER =
  'channel-video-completed-consumer';
export const CHANNEL_VIDEO_DELETED_CONSUMER = 'channel-video-deleted-consumer';

export const CHANNEL_MESSAGING_TOPOLOGY: ModuleTopology = {
  exchanges: [
    {
      name: USER_EVENTS_EXCHANGE,
      type: ExchangeType.TOPIC,
      options: { durable: true },
    },
  ],
  queues: [
    {
      queueName: CHANNEL_USER_CREATED_QUEUE,
      options: { durable: true },
      queueBindings: [
        {
          exchange: USER_EVENTS_EXCHANGE,
          routingKey: UserCreatedEvent.EVENT_NAME,
        },
      ],
    },
  ],
  routes: [
    {
      eventType: ChannelAvatarUpdatedEvent.EVENT_NAME,
      transport: TransportType.REDIS_STREAM,
      destination: ChannelAvatarUpdatedEvent.EVENT_NAME,
    },
    {
      eventType: CreatorFollowedEvent.EVENT_NAME,
      transport: TransportType.REDIS_STREAM,
      destination: CreatorFollowedEvent.EVENT_NAME,
    },
    {
      eventType: CreatorUnfollowedEvent.EVENT_NAME,
      transport: TransportType.REDIS_STREAM,
      destination: CreatorUnfollowedEvent.EVENT_NAME,
    },
    {
      eventType: ChannelCreatedEvent.EVENT_NAME,
      transport: TransportType.REDIS_STREAM,
      destination: ChannelCreatedEvent.EVENT_NAME,
    },
  ],
};

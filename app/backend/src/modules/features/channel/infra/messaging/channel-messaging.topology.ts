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

export const CHANNEL_MESSAGING_TOPOLOGY: ModuleTopology = {
  exchanges: [
    {
      name: 'user.events',
      type: ExchangeType.TOPIC,
      options: { durable: true },
    },
  ],
  queues: [
    {
      queueName: 'channel.user-created.queue',
      options: { durable: true },
      queueBindings: [
        {
          exchange: 'user.events',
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

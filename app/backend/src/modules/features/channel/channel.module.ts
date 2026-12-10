import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MessagingModule } from '../../core/messaging';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { CreateDefaultChannelHandler } from './application/handlers/create-default-channel.handler';
import { DecrementChannelVideoCountHandler } from './application/handlers/decrement-channel-video-count.handler';
import { IncrementChannelVideoCountHandler } from './application/handlers/increment-channel-video-count.handler';
import { SyncChannelAvatarHandler } from './application/handlers/sync-channel-avatar.handler';
import { ChannelService } from './application/services/channel.service';
import { CHANNEL_QUERY_CONTRACT } from './contracts/channel-query.contract';
import { CHANNEL_SEARCH_CONTRACT } from './contracts/channel-search.contract';
import { ChannelFollower } from './domain/entities/channel-follower.entity';
import { Channel } from './domain/entities/channel.entity';
import { ChannelController } from './infra/controllers/channel.controller';
import { ChannelEventsConsumer } from './infra/listeners/channel-user-created.consumer';
import { ChannelUserUpdatedConsumer } from './infra/listeners/channel-user-updated.consumer';
import { ChannelVideoDeletedConsumer } from './infra/listeners/channel-video-deleted.consumer';
import { ChannelVideoProcessCompletedConsumer } from './infra/listeners/channel-video-process-completed.consumer';
import { CHANNEL_MESSAGING_TOPOLOGY } from './infra/messaging/channel-messaging.topology';

@Module({
  imports: [
    TypeOrmModule.forFeature([Channel, ChannelFollower]),
    AuthModule,
    UserModule,
    MessagingModule.forFeature(CHANNEL_MESSAGING_TOPOLOGY),
  ],
  controllers: [ChannelController],
  providers: [
    ChannelService,
    CreateDefaultChannelHandler,
    SyncChannelAvatarHandler,
    IncrementChannelVideoCountHandler,
    DecrementChannelVideoCountHandler,
    ChannelEventsConsumer,
    ChannelUserUpdatedConsumer,
    ChannelVideoProcessCompletedConsumer,
    ChannelVideoDeletedConsumer,
    {
      provide: CHANNEL_QUERY_CONTRACT,
      useExisting: ChannelService,
    },
    {
      provide: CHANNEL_SEARCH_CONTRACT,
      useExisting: ChannelService,
    },
  ],
  exports: [
    TypeOrmModule,
    ChannelService,
    CHANNEL_QUERY_CONTRACT,
    CHANNEL_SEARCH_CONTRACT,
  ],
})
export class ChannelModule {}

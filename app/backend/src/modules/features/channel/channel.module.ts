import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { ChannelEventsHandler } from './application/handlers/channel-events.handler';
import { ChannelService } from './application/services/channel.service';
import { CHANNEL_QUERY_CONTRACT } from './contracts/channel-query.contract';
import { CHANNEL_SEARCH_CONTRACT } from './contracts/channel-search.contract';
import { ChannelFollower } from './domain/entities/channel-follower.entity';
import { Channel } from './domain/entities/channel.entity';
import { ChannelController } from './infra/controllers/channel.controller';
import { OptionalJwtGuard } from './infra/guards/optional-jwt.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([Channel, ChannelFollower]),
    AuthModule,
    UserModule,
  ],
  controllers: [ChannelController],
  providers: [
    ChannelService,
    ChannelEventsHandler,
    OptionalJwtGuard,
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

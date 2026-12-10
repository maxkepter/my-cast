import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MessagingModule } from '../../core/messaging';
import { SyncUserAvatarHandler } from './application/handlers/sync-user-avatar.handler';
import { UserService } from './application/services/user.service';
import { USER_QUERY_CONTRACT } from './contracts/user-query.contract';
import { User } from './domain/entities/user.entity';
import { UserChannelAvatarConsumer } from './infra/listeners/user-channel-avatar.consumer';
import { USER_MESSAGING_TOPOLOGY } from './infra/messaging/user-messaging.topology';

@Module({
  imports: [
    TypeOrmModule.forFeature([User]),
    MessagingModule.forFeature(USER_MESSAGING_TOPOLOGY),
  ],
  controllers: [],
  providers: [
    UserService,
    SyncUserAvatarHandler,
    UserChannelAvatarConsumer,
    { provide: USER_QUERY_CONTRACT, useExisting: UserService },
  ],
  exports: [UserService, USER_QUERY_CONTRACT],
})
export class UserModule {}

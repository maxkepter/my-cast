import { Module } from '@nestjs/common';
import { CacheModule } from './cache/cache.module';
import { InternalComModule } from './internal-com/internal-com.module';
import { MailModule } from './mail/mail.module';
import { StorageModule } from './storage/storage.module';
import { MessagingModule } from './messaging/messaging.module';

@Module({
  imports: [
    CacheModule,
    MailModule,
    InternalComModule,
    StorageModule,
    MessagingModule,
  ],
  controllers: [],
  providers: [],
  exports: [
    CacheModule,
    MailModule,
    InternalComModule,
    StorageModule,
    MessagingModule,
  ],
})
export class CoreModule {}

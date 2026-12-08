import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { InternalComModule } from './internal-com/internal-com.module';
import { JobWatcherModule } from './job-watcher/job-watcher.module';
import { MessagingModule } from './messaging/messaging.module';
import { StorageModule } from './storage/storage.module';
import { VideoProcessModule } from './video-process/videoprocess.module';

@Module({
  imports: [
    DatabaseModule,
    InternalComModule,
    JobWatcherModule,
    MessagingModule,
    StorageModule,
    VideoProcessModule,
  ],
  controllers: [],
  providers: [],
  exports: [
    DatabaseModule,
    InternalComModule,
    JobWatcherModule,
    MessagingModule,
    StorageModule,
  ],
})
export class CoreModule {}

import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JobWatcherFactoryService } from './application/services/job-watcher-factory.service';
import { JOB_WATCHER_FACTORY } from './contracts/job-watcher.contract';

@Global()
@Module({
  imports: [ConfigModule],
  controllers: [],
  providers: [
    JobWatcherFactoryService,
    {
      provide: JOB_WATCHER_FACTORY,
      useExisting: JobWatcherFactoryService,
    },
  ],
  exports: [JOB_WATCHER_FACTORY, JobWatcherFactoryService],
})
export class JobWatcherModule {}

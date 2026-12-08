import 'reflect-metadata';
import {
  AmqpConnection,
  AmqpConnectionManager,
} from '@golevelup/nestjs-rabbitmq';
import { Global, Module } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { getDataSourceToken, getRepositoryToken } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { VIDEO_TRANSCODE_CONTRACT } from '../infra/video-transcode';
import { CoreModule } from './core.module';
import { DatabaseModule } from './database/database.module';
import { InternalComModule } from './internal-com/internal-com.module';
import { JobWatcherFactoryService } from './job-watcher/application/services/job-watcher-factory.service';
import {
  JOB_WATCHER_FACTORY,
  JobWatcherFactory,
} from './job-watcher/contracts/job-watcher.contract';
import { JobWatcherModule } from './job-watcher/job-watcher.module';
import { InboxEntity } from './messaging/domain/entities/inbox.entity';
import { OutboxEntity } from './messaging/domain/entities/outbox.entity';
import { MessagingModule } from './messaging/messaging.module';
import { StorageModule } from './storage/storage.module';
import { VideoProcessModule } from './video-process/videoprocess.module';

const createRepoMock = () => ({
  create: vi.fn(),
  save: vi.fn(),
  findOne: vi.fn(),
  find: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  createQueryBuilder: vi.fn(),
});

@Global()
@Module({
  providers: [
    {
      provide: VIDEO_TRANSCODE_CONTRACT,
      useValue: { transcode: vi.fn() },
    },
  ],
  exports: [VIDEO_TRANSCODE_CONTRACT],
})
class FakeVideoTranscodeModule {}

describe('CoreModule', () => {
  it('declares JobWatcherModule in both imports and exports metadata', () => {
    const imports = Reflect.getMetadata(
      MODULE_METADATA.IMPORTS,
      CoreModule,
    ) as unknown[];
    const exportsList = Reflect.getMetadata(
      MODULE_METADATA.EXPORTS,
      CoreModule,
    ) as unknown[];

    expect(imports).toEqual([
      DatabaseModule,
      InternalComModule,
      JobWatcherModule,
      MessagingModule,
      StorageModule,
      VideoProcessModule,
    ]);
    expect(exportsList).toEqual([
      DatabaseModule,
      InternalComModule,
      JobWatcherModule,
      MessagingModule,
      StorageModule,
    ]);
  });

  it('compiles CoreModule and resolves JOB_WATCHER_FACTORY from real NestJS DI', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        ScheduleModule.forRoot(),
        FakeVideoTranscodeModule,
        CoreModule,
      ],
    })
      .overrideProvider(getDataSourceToken())
      .useValue({
        destroy: vi.fn(),
        getRepository: vi.fn().mockReturnValue(createRepoMock()),
        manager: {},
      })
      .overrideProvider(getRepositoryToken(OutboxEntity))
      .useValue(createRepoMock())
      .overrideProvider(getRepositoryToken(InboxEntity))
      .useValue(createRepoMock())
      .overrideProvider(AmqpConnection)
      .useValue({
        publish: vi.fn().mockResolvedValue(true),
        managedChannel: { addSetup: vi.fn().mockResolvedValue(undefined) },
      })
      .overrideProvider(AmqpConnectionManager)
      .useValue({
        getConnection: vi.fn(),
        getConnections: vi.fn().mockReturnValue([]),
        addConnection: vi.fn(),
        close: vi.fn().mockResolvedValue(undefined),
        clearConnections: vi.fn(),
      })
      .overrideProvider(Redis)
      .useValue({
        xadd: vi.fn().mockResolvedValue('1700000000000-0'),
        xgroup: vi.fn().mockResolvedValue('OK'),
        xreadgroup: vi.fn().mockResolvedValue(null),
        xack: vi.fn().mockResolvedValue(1),
        xautoclaim: vi.fn().mockResolvedValue(['0-0', [], []]),
        xpending: vi.fn().mockResolvedValue([]),
      })
      .compile();

    const factory = moduleRef.get<JobWatcherFactory>(JOB_WATCHER_FACTORY);
    const service = moduleRef.get(JobWatcherFactoryService);

    expect(factory).toBe(service);
    expect(factory).toBeInstanceOf(JobWatcherFactoryService);

    const session = factory.createSession({ autoStart: false });
    expect(session).toBeDefined();
    session.complete();

    await moduleRef.close();
  });
});

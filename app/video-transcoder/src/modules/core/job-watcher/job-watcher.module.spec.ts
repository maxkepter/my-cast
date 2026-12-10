import 'reflect-metadata';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobWatcherFactoryService } from './application/services/job-watcher-factory.service';
import {
  JOB_WATCHER_FACTORY,
  JobWatcherFactory,
} from './contracts/job-watcher.contract';
import { JobWatcherModule } from './job-watcher.module';

describe('JobWatcherModule', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('declares expected @Module imports and exports', () => {
    const imports = Reflect.getMetadata(
      MODULE_METADATA.IMPORTS,
      JobWatcherModule,
    ) as unknown[];
    const exportsList = Reflect.getMetadata(
      MODULE_METADATA.EXPORTS,
      JobWatcherModule,
    ) as unknown[];

    expect(imports).toEqual([ConfigModule]);
    expect(exportsList).toEqual([
      JOB_WATCHER_FACTORY,
      JobWatcherFactoryService,
    ]);
  });

  it('resolves JOB_WATCHER_FACTORY to JobWatcherFactoryService with ConfigModule', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              JOB_WATCHER_SURVEY_BUDGET_MS: '120000',
              JOB_WATCHER_SURVEY_STALL_TIMEOUT_MS: '30000',
              JOB_WATCHER_STALL_TIMEOUT_MS: '90000',
              JOB_WATCHER_HARD_MAX_DURATION_MS: '600000',
            }),
          ],
        }),
        JobWatcherModule,
      ],
    }).compile();

    const factory = moduleRef.get<JobWatcherFactory>(JOB_WATCHER_FACTORY);
    const service = moduleRef.get(JobWatcherFactoryService);
    expect(factory).toBe(service);
    expect(factory).toBeInstanceOf(JobWatcherFactoryService);

    vi.useFakeTimers();
    const session = factory.createSession();
    expect(session.effectiveBudgetMs).toBe(120_000);
    expect(session.hardMaxDurationMs).toBe(600_000);
    session.complete();
    await moduleRef.close();
  });

  it('works without ConfigService when optional dependency is absent', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JobWatcherModule],
    })
      .overrideProvider(ConfigService)
      .useValue(undefined)
      .compile();

    const factory = moduleRef.get<JobWatcherFactory>(JOB_WATCHER_FACTORY);
    expect(factory).toBeInstanceOf(JobWatcherFactoryService);

    vi.useFakeTimers();
    const session = factory.createSession();
    expect(session.effectiveBudgetMs).toBe(300_000);
    expect(session.hardMaxDurationMs).toBe(39_600_000);
    session.complete();
    await moduleRef.close();
  });
});

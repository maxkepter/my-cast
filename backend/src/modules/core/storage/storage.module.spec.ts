import { describe, it, expect, vi } from 'vitest';
import { Global, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AuthModule } from '../../features/auth/auth.module';
import { StorageModule } from './storage.module';
import { StorageInternalController } from './infrastructure/controllers/storage-internal.controller';
import { InternalServiceKeyGuard } from './infrastructure/guards/internal-service-key.guard';
import { STORAGE_INTERNAL_CONTRACT } from './application/ports/storage-internal.port';
import { StorageObject } from './domain/entities/storage.entity';
import { StorageNode } from './domain/entities/storage-node.entity';
import { STORAGE_CONTRACT } from './contracts/storage.contract';
import { S3StorageService } from './infrastructure/s3-storage.service';
import { DeleteStorageHandler } from './application/handlers/delete-storage.handler';
import { StorageInterceptor } from './infrastructure/interceptors/storage.interceptor';
import { StoragePoolManager } from './application/services/storage-pool-manager';
import { StorageNodeAdminService } from './application/services/storage-node-admin.service';
import { STORAGE_NODE_ADMIN_SERVICE } from './application/ports/storage-node-admin.port';
import { STORAGE_NODE_REPOSITORY } from './domain/repositories/storage-node.repository.interface';
import { STORAGE_POOL_MANAGER } from './application/ports/storage-pool-manager.port';
import { S3_BUCKET_PROBE } from './application/ports/s3-bucket-probe.interface';
import { StorageNodeDeletionPolicy } from './application/policies/storage-node-deletion.policy';
import { StorageNodeTypeOrmRepository } from './infrastructure/repositories/storage-node.typeorm.repository';
import { S3BucketProbeAdapter } from './infrastructure/adapters/s3-bucket-probe.adapter';
import { StorageExceptionInterceptor } from './infrastructure/interceptors/storage-exception.interceptor';
import { StorageListener } from './infrastructure/listeners/storage.listener';
import { S3Client } from '@aws-sdk/client-s3';
import { Reflector } from '@nestjs/core';
import { DeleteStorageEvent } from './domain/events/delete-storage.event';
import {
  INBOX_SERVICE,
  MessagingModule,
  TOPOLOGY_REGISTRY,
  TopologyRegistry,
} from '../messaging';
import { STORAGE_MESSAGING_TOPOLOGY } from './infrastructure/messaging/storage-messaging.topology';
import { StorageKeyValidationPolicy } from './domain/policies/storage-key-validation.policy';

describe('StorageModule Dependency Resolution', () => {
  it('resolves S3StorageService and STORAGE_CONTRACT without circular/unknown dependencies', async () => {
    const mockStorageRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      delete: vi.fn().mockResolvedValue({ affected: 1 }),
    };

    const mockNodeRepo = {
      find: vi.fn().mockResolvedValue([]),
      findById: vi.fn(),
      findAll: vi.fn(),
      findActiveNodes: vi.fn(),
      existsById: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      save: vi.fn(),
      countReadyByNodeId: vi.fn().mockResolvedValue(0),
      sumReadyBytesByNodeId: vi.fn().mockResolvedValue(0),
    };

    const mockInboxService = {
      tryInsert: vi.fn(),
      findByEventAndConsumer: vi.fn(),
      markAsProcessed: vi.fn(),
      markAsFailed: vi.fn(),
      deleteProcessedBefore: vi.fn(),
      executeOnce: vi.fn(async (_req, data, handler) => {
        await handler.handle(data);
        return true;
      }),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        StorageNodeAdminService,
        {
          provide: STORAGE_NODE_ADMIN_SERVICE,
          useExisting: StorageNodeAdminService,
        },
        StorageNodeDeletionPolicy,
        StoragePoolManager,
        S3BucketProbeAdapter,
        StorageNodeTypeOrmRepository,
        {
          provide: STORAGE_NODE_REPOSITORY,
          useExisting: StorageNodeTypeOrmRepository,
        },
        { provide: S3_BUCKET_PROBE, useExisting: S3BucketProbeAdapter },
        {
          provide: STORAGE_POOL_MANAGER,
          useExisting: StoragePoolManager,
        },
        {
          provide: S3Client,
          useValue: new S3Client({ region: 'us-east-1' }),
        },
        {
          provide: getRepositoryToken(StorageObject),
          useValue: mockStorageRepo,
        },
        {
          provide: getRepositoryToken(StorageNode),
          useValue: mockNodeRepo,
        },
        {
          provide: S3StorageService,
          inject: [
            S3Client,
            getRepositoryToken(StorageObject),
            StoragePoolManager,
          ],
          useFactory: (client, repository, pool) =>
            new S3StorageService(client, undefined, repository, pool),
        },
        { provide: STORAGE_CONTRACT, useExisting: S3StorageService },
        DeleteStorageHandler,
        StorageInterceptor,
        StorageExceptionInterceptor,
        { provide: INBOX_SERVICE, useValue: mockInboxService },
        StorageListener,
        Reflector,
      ],
    }).compile();

    const s3Service = moduleRef.get<S3StorageService>(S3StorageService);
    const storageContract = moduleRef.get(STORAGE_CONTRACT);
    const deleteHandler = moduleRef.get(DeleteStorageHandler);
    const interceptor = moduleRef.get(StorageInterceptor);
    const listener = moduleRef.get(StorageListener);

    expect(s3Service).toBeInstanceOf(S3StorageService);
    expect(storageContract).toBe(s3Service);
    expect(deleteHandler).toBeInstanceOf(DeleteStorageHandler);
    expect(interceptor).toBeInstanceOf(StorageInterceptor);
    expect(listener).toBeInstanceOf(StorageListener);

    // Verify DeleteStorageHandler uses resolved storageService
    const deleteSpy = vi
      .spyOn(s3Service, 'delete')
      .mockResolvedValue(undefined);
    await deleteHandler.handle(new DeleteStorageEvent(['test-key-1']));
    expect(deleteSpy).toHaveBeenCalledWith('test-key-1');
  });

  it('resolves the full StorageModule DI wiring including StorageInternalController and STORAGE_INTERNAL_CONTRACT', async () => {
    @Module({})
    class MockAuthModule {}
    @Global()
    @Module({
      providers: [
        { provide: INBOX_SERVICE, useValue: { executeOnce: vi.fn() } },
        { provide: TOPOLOGY_REGISTRY, useValue: { register: vi.fn() } },
      ],
      exports: [INBOX_SERVICE, TOPOLOGY_REGISTRY],
    })
    class MockMessagingModule {}

    const moduleRef = await Test.createTestingModule({
      imports: [MockMessagingModule, StorageModule],
    })
      .overrideModule(AuthModule)
      .useModule(MockAuthModule)
      .overrideProvider(getRepositoryToken(StorageNode))
      .useValue({ find: vi.fn().mockResolvedValue([]) })
      .overrideProvider(getRepositoryToken(StorageObject))
      .useValue({})
      .compile();
    await moduleRef.init();
    const storage = moduleRef.select(StorageModule);
    const s3Service = storage.get(S3StorageService, { strict: true });
    expect(
      storage.get(StorageKeyValidationPolicy, { strict: true }),
    ).toBeInstanceOf(StorageKeyValidationPolicy);
    expect(s3Service).toBeInstanceOf(S3StorageService);
    expect(storage.get(STORAGE_CONTRACT, { strict: true })).toBe(s3Service);
    expect(storage.get(STORAGE_INTERNAL_CONTRACT, { strict: true })).toBe(
      s3Service,
    );
    expect(
      storage.get(StorageInternalController, { strict: true }),
    ).toBeInstanceOf(StorageInternalController);
    expect(
      storage.get(InternalServiceKeyGuard, { strict: true }),
    ).toBeInstanceOf(InternalServiceKeyGuard);
    expect(
      storage.get(STORAGE_NODE_ADMIN_SERVICE, { strict: true }),
    ).toBeInstanceOf(StorageNodeAdminService);
    expect(storage.get(StorageInterceptor, { strict: true })).toBeInstanceOf(
      StorageInterceptor,
    );
    expect(
      storage.get(StorageExceptionInterceptor, { strict: true }),
    ).toBeInstanceOf(StorageExceptionInterceptor);
    await moduleRef.close();
  });

  it('registers STORAGE_MESSAGING_TOPOLOGY via MessagingModule.forFeature in isolation', async () => {
    const registerSpy = vi.fn();
    const registryMock: TopologyRegistry = {
      register: registerSpy,
      getExchanges: vi.fn().mockReturnValue([]),
      getQueues: vi.fn().mockReturnValue([]),
      resolve: vi.fn().mockReturnValue([]),
    };
    const inboxServiceMock = {
      tryInsert: vi.fn(),
      findByEventAndConsumer: vi.fn(),
      markAsProcessed: vi.fn(),
      markAsFailed: vi.fn(),
      deleteProcessedBefore: vi.fn(),
      executeOnce: vi.fn(async (_req, data, handler) => {
        await handler.handle(data);
        return true;
      }),
    };

    @Global()
    @Module({
      providers: [
        { provide: TOPOLOGY_REGISTRY, useValue: registryMock },
        { provide: INBOX_SERVICE, useValue: inboxServiceMock },
      ],
      exports: [TOPOLOGY_REGISTRY, INBOX_SERVICE],
    })
    class MockMessagingHostModule {}

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [
        MockMessagingHostModule,
        MessagingModule.forFeature(STORAGE_MESSAGING_TOPOLOGY),
      ],
      providers: [
        {
          provide: DeleteStorageHandler,
          useValue: { handle: vi.fn().mockResolvedValue(undefined) },
        },
        StorageListener,
      ],
    }).compile();

    await moduleRef.init();

    expect(registerSpy).toHaveBeenCalledWith(STORAGE_MESSAGING_TOPOLOGY);
    expect(moduleRef.get(StorageListener)).toBeInstanceOf(StorageListener);

    await moduleRef.close();
  });
});

import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from '../../features/auth/auth.module';
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorageObject } from './domain/entities/storage.entity';
import { StorageNode } from './domain/entities/storage-node.entity';
import { S3Client } from '@aws-sdk/client-s3';

import { StorageAdminController } from './infrastructure/controllers/storage-admin.controller';
import { StorageInternalController } from './infrastructure/controllers/storage-internal.controller';
import { InternalServiceKeyGuard } from './infrastructure/guards/internal-service-key.guard';
import { S3StorageService } from './infrastructure/s3-storage.service';
import { StorageInterceptor } from './infrastructure/interceptors/storage.interceptor';
import { StorageExceptionInterceptor } from './infrastructure/interceptors/storage-exception.interceptor';
import { StorageListener } from './infrastructure/listeners/storage.listener';
import { DeleteStorageHandler } from './application/handlers/delete-storage.handler';
import { STORAGE_CONTRACT } from './contracts/storage.contract';
import { STORAGE_INTERNAL_CONTRACT } from './application/ports/storage-internal.port';
import { StoragePoolManager } from './application/services/storage-pool-manager';
import { StorageNodeAdminService } from './application/services/storage-node-admin.service';
import { STORAGE_NODE_ADMIN_SERVICE } from './application/ports/storage-node-admin.port';
import {
  STORAGE_NODE_REPOSITORY,
  StorageNodeRepository,
} from './domain/repositories/storage-node.repository.interface';
import { STORAGE_POOL_MANAGER } from './application/ports/storage-pool-manager.port';
import { S3_BUCKET_PROBE } from './application/ports/s3-bucket-probe.interface';
import { StorageNodeDeletionPolicy } from './application/policies/storage-node-deletion.policy';
import { StorageNodeTypeOrmRepository } from './infrastructure/repositories/storage-node.typeorm.repository';
import { S3BucketProbeAdapter } from './infrastructure/adapters/s3-bucket-probe.adapter';
import { MessagingModule } from '../messaging';
import { STORAGE_MESSAGING_TOPOLOGY } from './infrastructure/messaging/storage-messaging.topology';
import { StorageKeyValidationPolicy } from './domain/policies/storage-key-validation.policy';

@Global()
@Module({
  imports: [
    AuthModule,
    ConfigModule,
    TypeOrmModule.forFeature([StorageObject, StorageNode]),
    MessagingModule.forFeature(STORAGE_MESSAGING_TOPOLOGY),
  ],
  controllers: [StorageAdminController, StorageInternalController],
  providers: [
    StorageKeyValidationPolicy,
    StorageNodeDeletionPolicy,
    StorageNodeAdminService,
    {
      provide: STORAGE_NODE_ADMIN_SERVICE,
      useExisting: StorageNodeAdminService,
    },
    StoragePoolManager,
    { provide: STORAGE_POOL_MANAGER, useExisting: StoragePoolManager },
    S3BucketProbeAdapter,
    { provide: S3_BUCKET_PROBE, useExisting: S3BucketProbeAdapter },
    StorageNodeTypeOrmRepository,
    {
      provide: STORAGE_NODE_REPOSITORY,
      useExisting: StorageNodeTypeOrmRepository,
    },
    {
      provide: S3Client,
      useFactory: () => new S3Client({ region: 'us-east-1' }),
    },
    {
      provide: S3StorageService,
      inject: [
        S3Client,
        getRepositoryToken(StorageObject),
        StoragePoolManager,
        STORAGE_NODE_REPOSITORY,
        StorageKeyValidationPolicy,
        ConfigService,
      ],
      useFactory: (
        client: S3Client,
        repository: Repository<StorageObject>,
        pool: StoragePoolManager,
        nodes: StorageNodeRepository,
        policy: StorageKeyValidationPolicy,
        config: ConfigService,
      ) =>
        new S3StorageService(
          client,
          undefined,
          repository,
          pool,
          nodes,
          policy,
          config,
        ),
    },
    { provide: STORAGE_CONTRACT, useExisting: S3StorageService },
    { provide: STORAGE_INTERNAL_CONTRACT, useExisting: S3StorageService },
    InternalServiceKeyGuard,
    DeleteStorageHandler,
    StorageInterceptor,
    StorageExceptionInterceptor,
    StorageListener,
  ],
  exports: [
    STORAGE_CONTRACT,
    STORAGE_INTERNAL_CONTRACT,
    STORAGE_NODE_ADMIN_SERVICE,
    StorageInterceptor,
    StorageExceptionInterceptor,
  ],
})
export class StorageModule {}

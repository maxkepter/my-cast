import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { InternalComModule } from '../../internal-com/internal-com.module';
import { ClientModule } from '../../../infra/client/client.module';
import {
  CLOUD_STORAGE_SERVICE,
  STORAGE_CONTRACT,
} from './contracts/storage.contract';
import { HttpCloudStorageService } from './services/http-cloud-storage.service';

@Module({
  imports: [ConfigModule, InternalComModule, ClientModule],
  controllers: [],
  providers: [
    HttpCloudStorageService,
    {
      provide: STORAGE_CONTRACT,
      useExisting: HttpCloudStorageService,
    },
    {
      provide: CLOUD_STORAGE_SERVICE,
      useExisting: HttpCloudStorageService,
    },
  ],
  exports: [STORAGE_CONTRACT, CLOUD_STORAGE_SERVICE, HttpCloudStorageService],
})
export class CloudStorageModule {}

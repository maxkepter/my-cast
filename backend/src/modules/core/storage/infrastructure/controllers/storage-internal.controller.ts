import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  STORAGE_INTERNAL_CONTRACT,
  StorageInternalContract,
} from '../../application/ports/storage-internal.port';
import {
  STORAGE_CONTRACT,
  StorageContract,
} from '../../contracts/storage.contract';
import { StorageKeyValidationPolicy } from '../../domain/policies/storage-key-validation.policy';
import {
  BatchConfirmUploadReq,
  BatchPresignUploadReq,
  CleanupArtifactsReq,
} from '../../dtos/internal-storage.dto';
import { InternalServiceKeyGuard } from '../guards/internal-service-key.guard';
import { StorageExceptionInterceptor } from '../interceptors/storage-exception.interceptor';

@Controller('api/v1/storage')
@UseGuards(InternalServiceKeyGuard)
@UseInterceptors(StorageExceptionInterceptor)
export class StorageInternalController {
  constructor(
    @Inject(STORAGE_INTERNAL_CONTRACT)
    private readonly internal: StorageInternalContract,
    @Inject(STORAGE_CONTRACT)
    private readonly storage: StorageContract,
    private readonly keyPolicy: StorageKeyValidationPolicy,
  ) {}

  @Post('batch-presign-upload')
  @HttpCode(HttpStatus.OK)
  batchPresignUpload(@Body() body: BatchPresignUploadReq) {
    return this.internal.batchPresignUpload(body);
  }

  @Post('batch-confirm')
  @HttpCode(HttpStatus.OK)
  batchConfirm(@Body() body: BatchConfirmUploadReq) {
    return this.internal.batchConfirmUpload(body);
  }

  @Post('cleanup-artifacts')
  @HttpCode(HttpStatus.OK)
  cleanupArtifacts(@Body() body: CleanupArtifactsReq) {
    return this.internal.cleanupArtifacts(body);
  }

  @Get(':storageId/presigned-download')
  presignedDownload(
    @Param('storageId') storageId: string,
    @Query('expiresIn') expiresIn?: string,
  ) {
    this.keyPolicy.normalize(storageId);
    if (storageId.startsWith('videos/')) {
      this.keyPolicy.videoFolder(storageId);
    }
    const ttl = expiresIn === undefined ? undefined : Number(expiresIn);
    if (
      ttl !== undefined &&
      (!Number.isInteger(ttl) || ttl < 60 || ttl > 3600)
    ) {
      throw new BadRequestException('Invalid expiresIn');
    }
    return this.storage.getPresignedDownloadUrl(storageId, ttl);
  }
}

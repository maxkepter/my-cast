import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';
import { StorageInternalContract } from '../../application/ports/storage-internal.port';
import { StorageContract } from '../../contracts/storage.contract';
import { InvalidStorageInputException } from '../../domain/exceptions';
import { StorageKeyValidationPolicy } from '../../domain/policies/storage-key-validation.policy';
import {
  BatchConfirmUploadReq,
  BatchPresignUploadReq,
  CleanupArtifactsReq,
} from '../../dtos/internal-storage.dto';
import { InternalServiceKeyGuard } from '../guards/internal-service-key.guard';
import { StorageExceptionInterceptor } from '../interceptors/storage-exception.interceptor';
import { StorageInternalController } from './storage-internal.controller';

describe('StorageInternalController', () => {
  const videoId = '123e4567-e89b-42d3-a456-426614174000';
  const validationPipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const makeController = () => {
    const internal: StorageInternalContract = {
      batchPresignUpload: vi.fn().mockResolvedValue({
        videoId,
        nodeId: 'node-1',
        expiresAt: '2026-12-06T20:00:00.000Z',
        urls: [],
      }),
      batchConfirmUpload: vi.fn().mockResolvedValue({
        confirmed: true,
        confirmedCount: 1,
        totalFolderBytes: 100,
        missingKeys: [],
      }),
      cleanupArtifacts: vi.fn().mockResolvedValue({
        videoId,
        nodeId: 'node-1',
        deletedCount: 2,
        remainingFolderBytes: 50,
      }),
    };
    const storage = {
      getPresignedDownloadUrl: vi.fn().mockResolvedValue({
        storageId: `videos/${videoId}/video.mp4`,
        key: `videos/${videoId}/video.mp4`,
        url: 'https://s3.local/signed-get',
        expiresIn: 300,
      }),
    } as unknown as StorageContract;
    const controller = new StorageInternalController(
      internal,
      storage,
      new StorageKeyValidationPolicy(),
    );
    return { controller, internal, storage };
  };

  it('registers InternalServiceKeyGuard and StorageExceptionInterceptor on the controller', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      StorageInternalController,
    );
    const interceptors = Reflect.getMetadata(
      INTERCEPTORS_METADATA,
      StorageInternalController,
    );
    expect(guards).toContain(InternalServiceKeyGuard);
    expect(interceptors).toContain(StorageExceptionInterceptor);
  });

  it('delegates batch-presign-upload, batch-confirm, and cleanup-artifacts', async () => {
    const { controller, internal } = makeController();

    const presignReq = await validationPipe.transform(
      {
        videoId,
        nodeId: 'node-1',
        items: [{ key: `videos/${videoId}/hls/master.m3u8`, size: 120 }],
      },
      { type: 'body', metatype: BatchPresignUploadReq },
    );
    await controller.batchPresignUpload(presignReq);
    expect(internal.batchPresignUpload).toHaveBeenCalledWith(presignReq);

    const confirmReq = await validationPipe.transform(
      {
        videoId,
        nodeId: 'node-1',
        keys: [`videos/${videoId}/hls/master.m3u8`],
      },
      { type: 'body', metatype: BatchConfirmUploadReq },
    );
    await controller.batchConfirm(confirmReq);
    expect(internal.batchConfirmUpload).toHaveBeenCalledWith(confirmReq);

    const cleanupReq = await validationPipe.transform(
      { videoId, nodeId: 'node-1' },
      { type: 'body', metatype: CleanupArtifactsReq },
    );
    await controller.cleanupArtifacts(cleanupReq);
    expect(internal.cleanupArtifacts).toHaveBeenCalledWith(cleanupReq);
  });

  it('validates DTO constraints via ValidationPipe while allowing >100MB item size to reach service 413 check', async () => {
    await expect(
      validationPipe.transform(
        {
          videoId: 'not-a-uuid',
          nodeId: 'node-1',
          items: [{ key: `videos/${videoId}/hls/master.m3u8`, size: 100 }],
        },
        { type: 'body', metatype: BatchPresignUploadReq },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      validationPipe.transform(
        {
          videoId,
          nodeId: 'node-1',
          items: [],
        },
        { type: 'body', metatype: BatchPresignUploadReq },
      ),
    ).rejects.toThrow(BadRequestException);

    const oversizedReq = await validationPipe.transform(
      {
        videoId,
        nodeId: 'node-1',
        items: [{ key: `videos/${videoId}/hls/seg_001.ts`, size: 104_857_601 }],
      },
      { type: 'body', metatype: BatchPresignUploadReq },
    );
    expect(oversizedReq.items[0].size).toBe(104_857_601);
  });

  it('validates storageId against path traversal and expiresIn on presigned-download', async () => {
    const { controller, storage } = makeController();

    expect(() => controller.presignedDownload('../etc/passwd')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => controller.presignedDownload('videos//bad/video.mp4')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => controller.presignedDownload('/leading/slash.mp4')).toThrow(
      InvalidStorageInputException,
    );
    expect(() =>
      controller.presignedDownload('videos/not-a-uuid/video.mp4'),
    ).toThrow(InvalidStorageInputException);
    expect(() =>
      controller.presignedDownload(`videos/${videoId}/video.mp4`, '30'),
    ).toThrow(BadRequestException);

    const res = await controller.presignedDownload(
      `videos/${videoId}/video.mp4`,
      '300',
    );
    expect(storage.getPresignedDownloadUrl).toHaveBeenCalledWith(
      `videos/${videoId}/video.mp4`,
      300,
    );
    expect(res.url).toBe('https://s3.local/signed-get');
  });
});

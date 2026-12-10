import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  GUARDS_METADATA,
  INTERCEPTORS_METADATA,
} from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';
import { InternalTokenGuard } from '../../../internal-com';
import { StorageInternalContract } from '../../application/ports/storage-internal.port';
import { StorageContract } from '../../contracts/storage.contract';
import { InvalidStorageInputException } from '../../domain/exceptions';
import { StorageKeyValidationPolicy } from '../../domain/policies/storage-key-validation.policy';
import {
  BatchConfirmUploadReq,
  BatchPresignUploadReq,
  DeleteFolderSubPrefixesReq,
} from '../../dtos/internal-storage.dto';
import { StorageExceptionInterceptor } from '../interceptors/storage-exception.interceptor';
import { StorageInternalController } from './storage-internal.controller';

describe('StorageInternalController', () => {
  const folderKey = 'media/item-1/';
  const validationPipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const makeController = () => {
    const internal: StorageInternalContract = {
      batchPresignUpload: vi.fn().mockResolvedValue({
        folderKey,
        nodeId: 'node-1',
        expiresAt: '2026-12-06T20:00:00.000Z',
        urls: [],
      }),
      batchConfirmUpload: vi.fn().mockResolvedValue({
        folderKey,
        nodeId: 'node-1',
        confirmed: true,
        confirmedCount: 1,
        totalFolderBytes: 100,
        missingKeys: [],
      }),
      deleteFolderSubPrefixes: vi.fn().mockResolvedValue({
        folderKey,
        nodeId: 'node-1',
        deletedCount: 2,
        remainingFolderBytes: 50,
      }),
    };
    const storage = {
      getPresignedDownloadUrl: vi.fn().mockResolvedValue({
        storageId: `${folderKey}source.bin`,
        key: `${folderKey}source.bin`,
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

  it('registers InternalTokenGuard (via @InternalEndpoint) and StorageExceptionInterceptor on the controller', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      StorageInternalController,
    );
    const interceptors = Reflect.getMetadata(
      INTERCEPTORS_METADATA,
      StorageInternalController,
    );
    expect(guards).toContain(InternalTokenGuard);
    expect(interceptors).toContain(StorageExceptionInterceptor);
  });

  it('delegates batch-presign-upload, batch-confirm, and delete-subprefixes', async () => {
    const { controller, internal } = makeController();

    const presignReq = await validationPipe.transform(
      {
        folderKey,
        nodeId: 'node-1',
        items: [{ key: `${folderKey}renditions/master.m3u8`, size: 120 }],
      },
      { type: 'body', metatype: BatchPresignUploadReq },
    );
    await controller.batchPresignUpload(presignReq);
    expect(internal.batchPresignUpload).toHaveBeenCalledWith(presignReq);

    const confirmReq = await validationPipe.transform(
      {
        folderKey,
        nodeId: 'node-1',
        keys: [`${folderKey}renditions/master.m3u8`],
      },
      { type: 'body', metatype: BatchConfirmUploadReq },
    );
    await controller.batchConfirm(confirmReq);
    expect(internal.batchConfirmUpload).toHaveBeenCalledWith(confirmReq);

    const deleteReq = await validationPipe.transform(
      {
        folderKey,
        nodeId: 'node-1',
        subPrefixes: ['renditions/', 'sprites/'],
      },
      { type: 'body', metatype: DeleteFolderSubPrefixesReq },
    );
    await controller.deleteSubPrefixes(deleteReq);
    expect(internal.deleteFolderSubPrefixes).toHaveBeenCalledWith(deleteReq);
  });

  it('validates DTO constraints via ValidationPipe while allowing >100MB item size to reach service 413 check', async () => {
    await expect(
      validationPipe.transform(
        {
          folderKey: '',
          nodeId: 'node-1',
          items: [{ key: `${folderKey}renditions/master.m3u8`, size: 100 }],
        },
        { type: 'body', metatype: BatchPresignUploadReq },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      validationPipe.transform(
        {
          folderKey,
          nodeId: 'node-1',
          items: [],
        },
        { type: 'body', metatype: BatchPresignUploadReq },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      validationPipe.transform(
        {
          folderKey,
          nodeId: 'node-1',
          subPrefixes: [],
        },
        { type: 'body', metatype: DeleteFolderSubPrefixesReq },
      ),
    ).rejects.toThrow(BadRequestException);

    const oversizedReq = await validationPipe.transform(
      {
        folderKey,
        nodeId: 'node-1',
        items: [
          { key: `${folderKey}renditions/seg_001.ts`, size: 104_857_601 },
        ],
      },
      { type: 'body', metatype: BatchPresignUploadReq },
    );
    expect(oversizedReq.items[0].size).toBe(104_857_601);
  });

  it('validates storageId against path traversal and expiresIn on presigned-download generically', async () => {
    const { controller, storage } = makeController();

    expect(() => controller.presignedDownload('../etc/passwd')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => controller.presignedDownload('media//bad/file.bin')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => controller.presignedDownload('/leading/slash.bin')).toThrow(
      InvalidStorageInputException,
    );
    expect(() =>
      controller.presignedDownload(`${folderKey}source.bin`, '30'),
    ).toThrow(BadRequestException);

    const res = await controller.presignedDownload(
      `${folderKey}source.bin`,
      '300',
    );
    expect(storage.getPresignedDownloadUrl).toHaveBeenCalledWith(
      `${folderKey}source.bin`,
      300,
    );
    expect(res.url).toBe('https://s3.local/signed-get');
  });
});

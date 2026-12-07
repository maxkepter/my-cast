import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InternalHttpClientContract } from '../../../internal-com/contracts/internal-com.contract';
import { InternalHttpException } from '../../../internal-com/domain/exceptions/internal-com.exception';
import { ClientService } from '../../../../infra/client/application/client-service.interface';
import { HttpCloudStorageService } from './http-cloud-storage.service';
import {
  StorageClientException,
  StorageConnectionException,
  StorageNotFoundException,
} from '../domain/exceptions/storage-client.exception';
import {
  MockStorageContract,
  StorageUploadPayload,
} from '../contracts/storage.contract';

describe('HttpCloudStorageService', () => {
  let service: HttpCloudStorageService;
  let mockInternalClient: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let mockHttpClient: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let mockConfig: {
    get: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockInternalClient = {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    };

    mockHttpClient = {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    };

    mockConfig = {
      get: vi.fn((key: string, defaultValue?: any) => {
        if (key === 'BACKEND_STORAGE_PREFIX') return '/api/v1/storage';
        return defaultValue;
      }),
    };

    service = new HttpCloudStorageService(
      mockInternalClient as unknown as InternalHttpClientContract,
      mockHttpClient as unknown as ClientService,
      mockConfig as unknown as ConfigService,
    );
  });

  describe('upload', () => {
    it('should upload payload with headers via internalClient and return result', async () => {
      const payload: StorageUploadPayload = {
        key: 'media/item-1/source.bin',
        body: Buffer.from('test-binary-content'),
        originalName: 'source.bin',
        contentType: 'application/octet-stream',
        contentLength: 19,
        cacheControl: 'public, max-age=3600',
        metadata: { profile: 'standard' },
      };

      const expectedResult = {
        storageId: 's-123',
        key: 'media/item-1/source.bin',
        etag: 'etag-abc',
        originalName: 'source.bin',
      };

      mockInternalClient.post.mockResolvedValueOnce(expectedResult);

      const result = await service.upload(payload);

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/upload',
        payload.body,
        {
          headers: {
            'x-storage-key': 'media/item-1/source.bin',
            'content-type': 'application/octet-stream',
            'content-length': '19',
            'x-original-name': 'source.bin',
            'x-cache-control': 'public, max-age=3600',
            'x-metadata': JSON.stringify({ profile: 'standard' }),
          },
        },
      );
      expect(mockHttpClient.post).not.toHaveBeenCalled();
      expect(result).toEqual(expectedResult);
    });
  });

  describe('delete', () => {
    it('should send delete request with encoded storageId via internalClient', async () => {
      mockInternalClient.delete.mockResolvedValueOnce(undefined);

      await service.delete('folder/item#1');

      expect(mockInternalClient.delete).toHaveBeenCalledWith(
        '/api/v1/storage/folder%2Fitem%231',
      );
    });
  });

  describe('exists', () => {
    it('should return true when backend returns exists true', async () => {
      mockInternalClient.get.mockResolvedValueOnce({ exists: true });

      const result = await service.exists('obj-1');

      expect(mockInternalClient.get).toHaveBeenCalledWith(
        '/api/v1/storage/obj-1/exists',
      );
      expect(result).toBe(true);
    });

    it('should return false when backend returns exists false', async () => {
      mockInternalClient.get.mockResolvedValueOnce({ exists: false });

      const result = await service.exists('obj-1');

      expect(result).toBe(false);
    });

    it('should return false when backend responds with 404', async () => {
      mockInternalClient.get.mockRejectedValueOnce(
        new InternalHttpException('Not found', 404, { message: 'Not found' }),
      );

      const result = await service.exists('obj-1');

      expect(result).toBe(false);
    });

    it('should throw StorageConnectionException on 500 error', async () => {
      mockInternalClient.get.mockRejectedValueOnce(
        new InternalHttpException('Internal Server Error', 500, {
          message: 'Internal Server Error',
        }),
      );

      await expect(service.exists('obj-1')).rejects.toThrow(
        StorageConnectionException,
      );
    });
  });

  describe('getPresignedDownloadUrl', () => {
    it('should request presigned download url with expiresIn', async () => {
      const mockResult = {
        storageId: 'obj-1',
        key: 'media/item-1/source.bin',
        url: 'https://download.url',
        expiresIn: 1800,
      };
      mockInternalClient.get.mockResolvedValueOnce(mockResult);

      const result = await service.getPresignedDownloadUrl('obj-1', 1800);

      expect(mockInternalClient.get).toHaveBeenCalledWith(
        '/api/v1/storage/obj-1/presigned-download',
        { params: { expiresIn: 1800 } },
      );
      expect(result).toEqual(mockResult);
    });

    it('should request presigned download url without expiresIn params when omitted', async () => {
      mockInternalClient.get.mockResolvedValueOnce({
        url: 'https://download.url',
      });

      await service.getPresignedDownloadUrl('obj-1');

      expect(mockInternalClient.get).toHaveBeenCalledWith(
        '/api/v1/storage/obj-1/presigned-download',
        { params: undefined },
      );
    });

    it('should throw StorageNotFoundException on 404', async () => {
      mockInternalClient.get.mockRejectedValueOnce(
        new InternalHttpException('Object missing', 404, {
          message: 'Object missing',
        }),
      );

      await expect(
        service.getPresignedDownloadUrl('missing-id'),
      ).rejects.toThrow(StorageNotFoundException);
    });
  });

  describe('uploadGetPresignedDownloadUrl', () => {
    it('should upload and return presigned download url', async () => {
      const payload: StorageUploadPayload = {
        key: 'media/item-1/source.bin',
        body: Buffer.from('data'),
        contentType: 'application/octet-stream',
      };
      const mockResult = {
        storageId: 's-1',
        key: 'media/item-1/source.bin',
        url: 'https://download.url',
        expiresIn: 3600,
      };
      mockInternalClient.post.mockResolvedValueOnce(mockResult);

      const result = await service.uploadGetPresignedDownloadUrl(payload, 3600);

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/upload-presigned-download',
        payload.body,
        {
          headers: {
            'x-storage-key': 'media/item-1/source.bin',
            'content-type': 'application/octet-stream',
          },
          params: { expiresIn: 3600 },
        },
      );
      expect(result).toEqual(mockResult);
    });
  });

  describe('getPresignedUploadUrl', () => {
    it('should request presigned upload url with options', async () => {
      const mockResult = {
        storageId: 's-1',
        key: 's-1',
        url: 'https://upload.url',
        options: { expiresIn: 900, contentType: 'image/png' },
      };
      mockInternalClient.post.mockResolvedValueOnce(mockResult);

      const result = await service.getPresignedUploadUrl('s-1', {
        expiresIn: 900,
        contentType: 'image/png',
      });

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/presigned-upload',
        {
          storageId: 's-1',
          options: { expiresIn: 900, contentType: 'image/png' },
        },
      );
      expect(result).toEqual(mockResult);
    });
  });

  describe('getUrlByStorageId', () => {
    it('should return download result by storageId', async () => {
      const mockResult = {
        storageId: 's-1',
        key: 'media/item-1/source.bin',
        url: 'https://direct.url',
      };
      mockInternalClient.get.mockResolvedValueOnce(mockResult);

      const result = await service.getUrlByStorageId('s-1');

      expect(mockInternalClient.get).toHaveBeenCalledWith(
        '/api/v1/storage/s-1/url',
      );
      expect(result).toEqual(mockResult);
    });

    it('should throw StorageNotFoundException on 404', async () => {
      mockInternalClient.get.mockRejectedValueOnce(
        new InternalHttpException('Not found', 404, { message: 'Not found' }),
      );

      await expect(service.getUrlByStorageId('not-found')).rejects.toThrow(
        StorageNotFoundException,
      );
    });
  });

  describe('batchPresignUpload', () => {
    it('should call POST /api/v1/storage/batch-presign-upload via internalClient', async () => {
      const input = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        expiresInSeconds: 1800,
        items: [{ key: 'media/item-1/part-0.bin', size: 1024 }],
      };
      const expected = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        expiresAt: '2026-12-07T19:00:00.000Z',
        urls: [
          {
            key: 'media/item-1/part-0.bin',
            url: 'https://s3.local/presigned-put',
            expiresAt: '2026-12-07T19:00:00.000Z',
          },
        ],
      };
      mockInternalClient.post.mockResolvedValueOnce(expected);

      const result = await service.batchPresignUpload(input);

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/batch-presign-upload',
        input,
      );
      expect(mockHttpClient.post).not.toHaveBeenCalled();
      expect(result).toEqual(expected);
    });

    it('should throw StorageNotFoundException on 404', async () => {
      mockInternalClient.post.mockRejectedValueOnce(
        new InternalHttpException('Folder not found', 404, {
          message: 'Folder not found',
        }),
      );

      await expect(
        service.batchPresignUpload({
          folderKey: 'media/missing/',
          nodeId: 'node-a',
          items: [{ key: 'media/missing/part.bin', size: 128 }],
        }),
      ).rejects.toThrow(StorageNotFoundException);
    });
  });

  describe('batchConfirmUpload', () => {
    it('should call POST /api/v1/storage/batch-confirm via internalClient', async () => {
      const input = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        keys: ['media/item-1/part-0.bin'],
      };
      const expected = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        confirmed: true,
        confirmedCount: 1,
        totalFolderBytes: 1024,
        missingKeys: [],
      };
      mockInternalClient.post.mockResolvedValueOnce(expected);

      const result = await service.batchConfirmUpload(input);

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/batch-confirm',
        input,
      );
      expect(result).toEqual(expected);
    });

    it('should throw StorageClientException on 400', async () => {
      mockInternalClient.post.mockRejectedValueOnce(
        new InternalHttpException('Invalid keys', 400, {
          message: 'Invalid keys',
        }),
      );

      await expect(
        service.batchConfirmUpload({
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          keys: ['other/item/part.bin'],
        }),
      ).rejects.toThrow(StorageClientException);
    });
  });

  describe('deleteFolderSubPrefixes', () => {
    it('should call POST /api/v1/storage/delete-subprefixes via internalClient', async () => {
      const input = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        subPrefixes: ['segments/', 'sprites/'],
      };
      const expected = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        deletedCount: 5,
        remainingFolderBytes: 2048,
      };
      mockInternalClient.post.mockResolvedValueOnce(expected);

      const result = await service.deleteFolderSubPrefixes(input);

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/delete-subprefixes',
        input,
      );
      expect(result).toEqual(expected);
    });

    it('should throw StorageConnectionException on 500', async () => {
      mockInternalClient.post.mockRejectedValueOnce(
        new InternalHttpException('Upstream error', 500, {
          message: 'Upstream error',
        }),
      );

      await expect(
        service.deleteFolderSubPrefixes({
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          subPrefixes: ['segments/'],
        }),
      ).rejects.toThrow(StorageConnectionException);
    });
  });

  describe('backward compatibility aliases', () => {
    it('getPresignedDowloadUrl should call getPresignedDownloadUrl', async () => {
      const spy = vi.spyOn(service, 'getPresignedDownloadUrl');
      spy.mockResolvedValueOnce({
        storageId: 's-1',
        key: 's-1',
        url: 'https://url',
      });

      const res = await service.getPresignedDowloadUrl('s-1', 1200);

      expect(spy).toHaveBeenCalledWith('s-1', 1200);
      expect(res.url).toBe('https://url');
    });

    it('uploadGetPresignedDowloadUrl should call uploadGetPresignedDownloadUrl', async () => {
      const spy = vi.spyOn(service, 'uploadGetPresignedDownloadUrl');
      const payload: StorageUploadPayload = {
        key: 'k',
        body: Buffer.from('abc'),
      };
      spy.mockResolvedValueOnce({
        storageId: 's-1',
        key: 'k',
        url: 'https://url',
      });

      const res = await service.uploadGetPresignedDowloadUrl(payload, 600);

      expect(spy).toHaveBeenCalledWith(payload, 600);
      expect(res.url).toBe('https://url');
    });
  });

  describe('error handling', () => {
    it('should throw StorageClientException for 400 bad request', async () => {
      mockInternalClient.post.mockRejectedValueOnce(
        new InternalHttpException('Invalid payload key', 400, {
          message: 'Invalid payload key',
        }),
      );

      await expect(
        service.upload({ key: 'invalid', body: Buffer.from('') }),
      ).rejects.toThrow(StorageClientException);
    });

    it('should throw StorageConnectionException on network failure without response', async () => {
      mockInternalClient.delete.mockRejectedValueOnce(
        new Error('Network Error'),
      );

      await expect(service.delete('id-1')).rejects.toThrow(
        StorageConnectionException,
      );
    });

    it('should throw StorageConnectionException on ECONNABORTED timeout', async () => {
      const timeoutError: any = new Error('timeout of 5000ms exceeded');
      timeoutError.code = 'ECONNABORTED';
      mockInternalClient.get.mockRejectedValueOnce(timeoutError);

      await expect(service.getUrlByStorageId('id-1')).rejects.toThrow(
        StorageConnectionException,
      );
    });
  });

  describe('downloadToFile', () => {
    let tempDir: string;

    beforeEach(async () => {
      tempDir = await mkdtemp(join(tmpdir(), 'mycast-cloud-storage-test-'));
    });

    afterEach(async () => {
      await rm(tempDir, { recursive: true, force: true });
      vi.restoreAllMocks();
    });

    it('should download stream via pure httpClient to destination file and resolve destinationPath', async () => {
      const presignedUrl =
        'https://storage.local/media/item-1/source.bin?X-Amz-Signature=secret-token';
      const destinationPath = join(tempDir, 'source.bin');
      const content = Buffer.from('binary-media-payload-12345');

      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'media/item-1/source.bin',
        key: 'media/item-1/source.bin',
        url: presignedUrl,
        expiresIn: 3600,
      });
      mockHttpClient.get.mockResolvedValueOnce(Readable.from([content]));

      const resolvedPath = await service.downloadToFile(
        'media/item-1/source.bin',
        destinationPath,
      );

      expect(resolvedPath).toBe(destinationPath);
      expect(mockInternalClient.get).toHaveBeenCalledWith(
        '/api/v1/storage/media%2Fitem-1%2Fsource.bin/presigned-download',
        { params: undefined },
      );
      expect(mockHttpClient.get).toHaveBeenCalledWith(presignedUrl, {
        responseType: 'stream',
        timeout: 0,
      });
      // Ensure internalClient is never called with the external S3 presigned URL
      expect(mockInternalClient.get).toHaveBeenCalledTimes(1);

      const written = await readFile(destinationPath);
      expect(written.equals(content)).toBe(true);
    });

    it('should pass configured BACKEND_DOWNLOAD_TIMEOUT to httpClient.get', async () => {
      const customConfig = {
        get: vi.fn((key: string, defaultValue?: any) => {
          if (key === 'BACKEND_STORAGE_PREFIX') return '/api/v1/storage';
          if (key === 'BACKEND_DOWNLOAD_TIMEOUT') return '45000';
          return defaultValue;
        }),
      };
      const customService = new HttpCloudStorageService(
        mockInternalClient as unknown as InternalHttpClientContract,
        mockHttpClient as unknown as ClientService,
        customConfig as unknown as ConfigService,
      );
      const destinationPath = join(tempDir, 'custom-timeout.bin');
      const presignedUrl = 'https://storage.local/file.bin?sig=abc';

      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-1',
        key: 'file.bin',
        url: presignedUrl,
      });
      mockHttpClient.get.mockResolvedValueOnce(
        Readable.from([Buffer.from('ok')]),
      );

      await customService.downloadToFile('obj-1', destinationPath);

      expect(mockHttpClient.get).toHaveBeenCalledWith(presignedUrl, {
        responseType: 'stream',
        timeout: 45000,
      });
    });

    it('should throw StorageNotFoundException when presigned download returns 404', async () => {
      const destinationPath = join(tempDir, 'missing-presigned.bin');
      mockInternalClient.get.mockRejectedValueOnce(
        new InternalHttpException('Not found', 404, { message: 'Not found' }),
      );

      await expect(
        service.downloadToFile('missing-id', destinationPath),
      ).rejects.toThrow(StorageNotFoundException);
      expect(mockHttpClient.get).not.toHaveBeenCalled();
      expect(existsSync(destinationPath)).toBe(false);
    });

    it('should throw StorageNotFoundException when download request returns 404', async () => {
      const destinationPath = join(tempDir, 'missing-object.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'missing-id',
        key: 'missing.bin',
        url: 'https://storage.local/missing.bin?sig=secret',
      });
      mockHttpClient.get.mockRejectedValueOnce({
        response: { status: 404 },
        message: 'Request failed with status code 404',
      });

      await expect(
        service.downloadToFile('missing-id', destinationPath),
      ).rejects.toThrow(StorageNotFoundException);
      expect(existsSync(destinationPath)).toBe(false);
    });

    it('should throw StorageConnectionException on 5xx or network error', async () => {
      const destinationPath = join(tempDir, 'server-error.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-500',
        key: 'media/item-1/source.bin',
        url: 'https://storage.local/media/item-1/source.bin?sig=secret',
      });
      mockHttpClient.get.mockRejectedValueOnce({
        response: { status: 503 },
        message: 'Service Unavailable',
      });

      await expect(
        service.downloadToFile('obj-500', destinationPath),
      ).rejects.toThrow(StorageConnectionException);
      expect(existsSync(destinationPath)).toBe(false);
    });

    it('should throw StorageClientException when presigned URL is missing', async () => {
      const destinationPath = join(tempDir, 'no-url.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-1',
        key: 'media/item-1/source.bin',
        url: '',
      });

      await expect(
        service.downloadToFile('obj-1', destinationPath),
      ).rejects.toThrow(StorageClientException);
      expect(mockHttpClient.get).not.toHaveBeenCalled();
    });

    it('should delete partial file when stream errors mid-download', async () => {
      const destinationPath = join(tempDir, 'partial.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-stream-err',
        key: 'media/item-1/source.bin',
        url: 'https://storage.local/media/item-1/source.bin?sig=secret',
      });

      let pushed = false;
      const failingStream = new Readable({
        read() {
          if (!pushed) {
            pushed = true;
            this.push(Buffer.from('partial-chunk-before-failure'));
            setTimeout(() => {
              this.destroy(new Error('stream aborted mid-transfer'));
            }, 10);
          }
        },
      });
      mockHttpClient.get.mockResolvedValueOnce(failingStream);

      await expect(
        service.downloadToFile('obj-stream-err', destinationPath),
      ).rejects.toThrow(StorageConnectionException);
      expect(existsSync(destinationPath)).toBe(false);
    });

    it('should never log the presigned URL on success or failure', async () => {
      const secretUrl =
        'https://storage.local/private.bin?X-Amz-Credential=AKIATEST&X-Amz-Signature=super-secret-sig';
      const logSpies = [
        vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {}),
        vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {}),
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
        vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {}),
        vi.spyOn(Logger.prototype, 'verbose').mockImplementation(() => {}),
        vi.spyOn(console, 'log').mockImplementation(() => {}),
        vi.spyOn(console, 'warn').mockImplementation(() => {}),
        vi.spyOn(console, 'error').mockImplementation(() => {}),
      ];

      // Success path
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-secret',
        key: 'private.bin',
        url: secretUrl,
      });
      mockHttpClient.get.mockResolvedValueOnce(
        Readable.from([Buffer.from('secret-payload')]),
      );
      await service.downloadToFile('obj-secret', join(tempDir, 'ok.bin'));

      // Failure path
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-secret',
        key: 'private.bin',
        url: secretUrl,
      });
      mockHttpClient.get.mockRejectedValueOnce(new Error('Network Error'));
      await expect(
        service.downloadToFile('obj-secret', join(tempDir, 'fail.bin')),
      ).rejects.toThrow(StorageConnectionException);

      for (const spy of logSpies) {
        const serializedCalls = JSON.stringify(spy.mock.calls);
        expect(serializedCalls).not.toContain(secretUrl);
        expect(serializedCalls).not.toContain('super-secret-sig');
      }
    });

    it('MockStorageContract methods should resolve neutral defaults', async () => {
      const dest = '/tmp/mock-dest.bin';
      await expect(
        MockStorageContract.downloadToFile('any-id', dest),
      ).resolves.toBe(dest);

      const presignRes = await MockStorageContract.batchPresignUpload({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items: [{ key: 'media/item-1/source.bin', size: 100 }],
      });
      expect(presignRes.folderKey).toBe('media/item-1/');
      expect(presignRes.urls).toHaveLength(1);

      const confirmRes = await MockStorageContract.batchConfirmUpload({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        keys: ['media/item-1/source.bin'],
      });
      expect(confirmRes.confirmed).toBe(true);
      expect(confirmRes.confirmedCount).toBe(1);

      const deleteRes = await MockStorageContract.deleteFolderSubPrefixes({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        subPrefixes: ['segments/'],
      });
      expect(deleteRes.folderKey).toBe('media/item-1/');
      expect(deleteRes.deletedCount).toBe(0);
    });
  });
});

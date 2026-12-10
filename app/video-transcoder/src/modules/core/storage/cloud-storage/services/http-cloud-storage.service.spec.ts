import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InternalHttpClientContract } from '../../../internal-com/contracts/internal-com.contract';
import { InternalHttpException } from '../../../internal-com/domain/exceptions/internal-com.exception';
import { HttpCloudStorageService } from './http-cloud-storage.service';
import {
  StorageClientException,
  StorageConnectionException,
  StorageNotFoundException,
} from '../domain/exceptions/storage-client.exception';
import {
  BatchUploadFolderInput,
  MockStorageContract,
  StorageBatchUploadFileItem,
  StorageExternalFetchFn,
  StorageUploadPayload,
} from '../contracts/storage.contract';

async function drainWebBody(
  body: BodyInit | null | undefined,
): Promise<Buffer> {
  if (!body) {
    return Buffer.alloc(0);
  }
  const reader = (body as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

describe('HttpCloudStorageService', () => {
  let service: HttpCloudStorageService;
  let mockInternalClient: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let mockExternalFetch: ReturnType<typeof vi.fn>;
  let mockConfig: {
    get: ReturnType<typeof vi.fn>;
  };

  function createServiceWithConfig(
    overrides: Record<string, string | number> = {},
  ): HttpCloudStorageService {
    const cfg = {
      get: vi.fn((key: string, defaultValue?: unknown) => {
        if (key in overrides) return overrides[key];
        if (key === 'BACKEND_STORAGE_PREFIX') return '/api/v1/storage';
        if (key === 'UPLOAD_RETRY_BASE_DELAY_MS') return 1;
        return defaultValue;
      }),
    };
    return new HttpCloudStorageService(
      mockInternalClient as unknown as InternalHttpClientContract,
      mockExternalFetch as unknown as StorageExternalFetchFn,
      cfg as unknown as ConfigService,
    );
  }

  beforeEach(() => {
    mockInternalClient = {
      get: vi.fn(),
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    };

    mockExternalFetch = vi.fn();

    mockConfig = {
      get: vi.fn((key: string, defaultValue?: unknown) => {
        if (key === 'BACKEND_STORAGE_PREFIX') return '/api/v1/storage';
        if (key === 'UPLOAD_RETRY_BASE_DELAY_MS') return 1;
        return defaultValue;
      }),
    };

    service = new HttpCloudStorageService(
      mockInternalClient as unknown as InternalHttpClientContract,
      mockExternalFetch as unknown as StorageExternalFetchFn,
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
      expect(mockExternalFetch).not.toHaveBeenCalled();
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
    it('should request presigned download url with expiresIn and signal', async () => {
      const controller = new AbortController();
      const mockResult = {
        storageId: 'obj-1',
        key: 'media/item-1/source.bin',
        url: 'https://download.url',
        expiresIn: 1800,
      };
      mockInternalClient.get.mockResolvedValueOnce(mockResult);

      const result = await service.getPresignedDownloadUrl('obj-1', 1800, {
        signal: controller.signal,
      });

      expect(mockInternalClient.get).toHaveBeenCalledWith(
        '/api/v1/storage/obj-1/presigned-download',
        { params: { expiresIn: 1800 }, signal: controller.signal },
      );
      expect(result).toEqual(mockResult);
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
  });

  describe('batchPresignUpload / batchConfirmUpload / deleteFolderSubPrefixes', () => {
    it('should call control-plane endpoints via internalClient with signal', async () => {
      const controller = new AbortController();
      const presignInput = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        expiresInSeconds: 1800,
        items: [{ key: 'media/item-1/part-0.bin', size: 1024 }],
      };
      mockInternalClient.post.mockResolvedValueOnce({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        expiresAt: '2026-12-08T19:00:00.000Z',
        urls: [],
      });

      await service.batchPresignUpload(presignInput, {
        signal: controller.signal,
      });

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/batch-presign-upload',
        presignInput,
        { signal: controller.signal },
      );

      mockInternalClient.post.mockResolvedValueOnce({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        confirmed: true,
        confirmedCount: 1,
        totalFolderBytes: 1024,
        missingKeys: [],
      });

      await service.batchConfirmUpload(
        {
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          keys: ['media/item-1/part-0.bin'],
        },
        { signal: controller.signal },
      );

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/batch-confirm',
        {
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          keys: ['media/item-1/part-0.bin'],
        },
        { signal: controller.signal },
      );

      mockInternalClient.post.mockResolvedValueOnce({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        deletedCount: 3,
        remainingFolderBytes: 1024,
      });

      await service.deleteFolderSubPrefixes(
        {
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          subPrefixes: ['segments/'],
        },
        { signal: controller.signal },
      );

      expect(mockInternalClient.post).toHaveBeenCalledWith(
        '/api/v1/storage/delete-subprefixes',
        {
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          subPrefixes: ['segments/'],
        },
        { signal: controller.signal },
      );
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

      expect(spy).toHaveBeenCalledWith('s-1', 1200, undefined);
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

  describe('downloadToFile (Node 24 native fetch)', () => {
    let tempDir: string;

    beforeEach(async () => {
      tempDir = await mkdtemp(join(tmpdir(), 'mycast-cloud-storage-test-'));
    });

    afterEach(async () => {
      await rm(tempDir, { recursive: true, force: true });
      vi.restoreAllMocks();
    });

    it('should stream response via native fetch with redirect=error and report byte progress', async () => {
      const presignedUrl =
        'https://storage.local/media/item-1/source.bin?X-Amz-Signature=secret-token';
      const destinationPath = join(tempDir, 'source.bin');
      const content = Buffer.from('binary-media-payload-12345');
      const onProgress = vi.fn();

      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'media/item-1/source.bin',
        key: 'media/item-1/source.bin',
        url: presignedUrl,
        expiresIn: 3600,
      });
      mockExternalFetch.mockResolvedValueOnce(
        new Response(content, { status: 200 }),
      );

      const resolvedPath = await service.downloadToFile(
        'media/item-1/source.bin',
        destinationPath,
        { onProgress },
      );

      expect(resolvedPath).toBe(destinationPath);
      expect(mockExternalFetch).toHaveBeenCalledWith(
        presignedUrl,
        expect.objectContaining({
          method: 'GET',
          redirect: 'error',
        }),
      );
      expect(onProgress).toHaveBeenCalled();
      const totalReported = onProgress.mock.calls.reduce(
        (sum, call) => sum + Number(call[0]),
        0,
      );
      expect(totalReported).toBe(content.byteLength);

      const written = await readFile(destinationPath);
      expect(written.equals(content)).toBe(true);
    });

    it('should throw StorageNotFoundException when data-plane returns 404', async () => {
      const destinationPath = join(tempDir, 'missing-object.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'missing-id',
        key: 'missing.bin',
        url: 'https://storage.local/missing.bin?sig=secret',
      });
      mockExternalFetch.mockResolvedValueOnce(
        new Response('Not Found', { status: 404 }),
      );

      await expect(
        service.downloadToFile('missing-id', destinationPath),
      ).rejects.toThrow(StorageNotFoundException);
      expect(existsSync(destinationPath)).toBe(false);
    });

    it('should throw StorageConnectionException on 503 or 429', async () => {
      const destinationPath = join(tempDir, 'server-error.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-500',
        key: 'media/item-1/source.bin',
        url: 'https://storage.local/media/item-1/source.bin?sig=secret',
      });
      mockExternalFetch.mockResolvedValueOnce(
        new Response('Busy', { status: 503 }),
      );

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
      expect(mockExternalFetch).not.toHaveBeenCalled();
    });

    it('should delete partial file when stream errors mid-download', async () => {
      const destinationPath = join(tempDir, 'partial.bin');
      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-stream-err',
        key: 'media/item-1/source.bin',
        url: 'https://storage.local/media/item-1/source.bin?sig=secret',
      });

      const failingWebStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(Buffer.from('partial-chunk'));
          setTimeout(() => {
            controller.error(new Error('stream aborted mid-transfer'));
          }, 10);
        },
      });
      mockExternalFetch.mockResolvedValueOnce(
        new Response(failingWebStream, { status: 200 }),
      );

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

      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-secret',
        key: 'private.bin',
        url: secretUrl,
      });
      mockExternalFetch.mockResolvedValueOnce(
        new Response(Buffer.from('secret-payload'), { status: 200 }),
      );
      await service.downloadToFile('obj-secret', join(tempDir, 'ok.bin'));

      mockInternalClient.get.mockResolvedValueOnce({
        storageId: 'obj-secret',
        key: 'private.bin',
        url: secretUrl,
      });
      mockExternalFetch.mockRejectedValueOnce(new TypeError('fetch failed'));
      await expect(
        service.downloadToFile('obj-secret', join(tempDir, 'fail.bin')),
      ).rejects.toThrow(StorageConnectionException);

      for (const spy of logSpies) {
        const serializedCalls = JSON.stringify(spy.mock.calls);
        expect(serializedCalls).not.toContain(secretUrl);
        expect(serializedCalls).not.toContain('super-secret-sig');
      }
    });
  });

  describe('uploadFolderBatch (Native fetch Pool, Stream Factory, Tier-1 Retry & Recovery)', () => {
    let tempDir: string;

    beforeEach(async () => {
      tempDir = await mkdtemp(join(tmpdir(), 'mycast-batch-upload-test-'));
    });

    afterEach(async () => {
      await rm(tempDir, { recursive: true, force: true });
      vi.restoreAllMocks();
    });

    async function createLocalItems(
      count: number,
      prefix = 'media/item-1/segments',
    ): Promise<StorageBatchUploadFileItem[]> {
      const items: StorageBatchUploadFileItem[] = [];
      for (let i = 0; i < count; i++) {
        const fileName = `part_${String(i).padStart(4, '0')}.bin`;
        const localPath = join(tempDir, fileName);
        const content = Buffer.from(`payload-${i}`);
        await writeFile(localPath, content);
        items.push({
          key: `${prefix}/${fileName}`,
          localPath,
          size: content.byteLength,
          contentType: 'application/octet-stream',
          cacheControl: 'public, max-age=31536000, immutable',
        });
      }
      return items;
    }

    it('should upload parallel items via bounded pool, put finalSequentialItems strictly last, never send x-internal-service-key, and confirm', async () => {
      const parallelItems = await createLocalItems(6);
      const manifestPath = join(tempDir, 'index.manifest');
      const manifestContent = Buffer.from('#MANIFEST\npart_0000.bin\n');
      await writeFile(manifestPath, manifestContent);

      const finalItem: StorageBatchUploadFileItem = {
        key: 'media/item-1/index.manifest',
        localPath: manifestPath,
        size: manifestContent.byteLength,
        contentType: 'application/vnd.example.manifest',
        cacheControl: 'public, max-age=3600',
      };

      const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
      const putOrder: string[] = [];
      let activePuts = 0;
      let maxObservedConcurrency = 0;
      const beforeControlPlaneCalls: string[] = [];

      mockInternalClient.post.mockImplementation(
        async (
          url: string,
          body: { items?: Array<{ key: string }>; keys?: string[] },
        ) => {
          if (url.endsWith('/batch-presign-upload')) {
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              expiresAt: futureExpiry,
              urls: (body.items ?? []).map((item) => ({
                key: item.key,
                url: `https://s3.local/put/${encodeURIComponent(item.key)}?X-Amz-Signature=sig`,
                expiresAt: futureExpiry,
              })),
            };
          }
          if (url.endsWith('/batch-confirm')) {
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              confirmed: true,
              confirmedCount: body.keys?.length ?? 0,
              totalFolderBytes: 1024,
              missingKeys: [],
            };
          }
          throw new Error(`Unexpected URL ${url}`);
        },
      );

      mockExternalFetch.mockImplementation(
        async (
          url: string | URL | Request,
          init?: RequestInit & { duplex?: string },
        ) => {
          activePuts++;
          maxObservedConcurrency = Math.max(maxObservedConcurrency, activePuts);
          try {
            expect(init?.method).toBe('PUT');
            expect(init?.redirect).toBe('error');
            expect(init?.duplex).toBe('half');
            const headers = (init?.headers ?? {}) as Record<string, string>;
            expect(headers['x-internal-service-key']).toBeUndefined();

            const uploadedBytes = await drainWebBody(init?.body);
            expect(uploadedBytes.byteLength).toBeGreaterThan(0);

            await new Promise((r) => setTimeout(r, 10));
            const decodedKey = decodeURIComponent(
              String(url).split('/put/')[1].split('?')[0],
            );
            putOrder.push(decodedKey);
            return new Response(null, { status: 200 });
          } finally {
            activePuts--;
          }
        },
      );

      const onProgress = vi.fn();
      const result = await service.uploadFolderBatch({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items: parallelItems,
        finalSequentialItems: [finalItem],
        concurrency: 3,
        hooks: {
          onProgress,
          beforeControlPlaneCall: async (op) => {
            beforeControlPlaneCalls.push(op);
          },
        },
      });

      expect(result).toEqual({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        uploadedCount: 7,
        totalFolderBytes: 1024,
      });
      expect(maxObservedConcurrency).toBeLessThanOrEqual(3);
      expect(maxObservedConcurrency).toBeGreaterThan(1);
      expect(putOrder[putOrder.length - 1]).toBe('media/item-1/index.manifest');
      expect(beforeControlPlaneCalls).toEqual([
        'batchPresignUpload',
        'batchConfirmUpload',
      ]);
      expect(onProgress).toHaveBeenCalled();
    });

    it('should auto-chunk presign <= 1000 and confirm <= 5000', async () => {
      const chunkedService = createServiceWithConfig({
        STORAGE_BATCH_PRESIGN_MAX_ITEMS: 3,
        STORAGE_BATCH_CONFIRM_MAX_KEYS: 4,
      });
      const items = await createLocalItems(7);
      const futureExpiry = new Date(Date.now() + 3600_000).toISOString();

      const presignChunkLengths: number[] = [];
      const confirmChunkLengths: number[] = [];

      mockInternalClient.post.mockImplementation(
        async (
          url: string,
          body: { items?: Array<{ key: string }>; keys?: string[] },
        ) => {
          if (url.endsWith('/batch-presign-upload')) {
            presignChunkLengths.push(body.items?.length ?? 0);
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              expiresAt: futureExpiry,
              urls: (body.items ?? []).map((item) => ({
                key: item.key,
                url: `https://s3.local/put/${encodeURIComponent(item.key)}`,
                expiresAt: futureExpiry,
              })),
            };
          }
          if (url.endsWith('/batch-confirm')) {
            confirmChunkLengths.push(body.keys?.length ?? 0);
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              confirmed: true,
              confirmedCount: body.keys?.length ?? 0,
              totalFolderBytes: 700,
              missingKeys: [],
            };
          }
          throw new Error(`Unexpected URL ${url}`);
        },
      );

      mockExternalFetch.mockImplementation(async (_url, init) => {
        await drainWebBody(init?.body);
        return new Response(null, { status: 200 });
      });

      const res = await chunkedService.uploadFolderBatch({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items,
        concurrency: 2,
      });

      expect(res.uploadedCount).toBe(7);
      expect(presignChunkLengths).toEqual([3, 3, 1]);
      expect(confirmChunkLengths).toEqual([4, 3]);
    });

    it('should reopen fresh stream from byte 0 on Tier-1 503 retry and invoke pauseStall/resumeStall when all workers sleep', async () => {
      const items = await createLocalItems(1);
      const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
      const attemptPayloads: string[] = [];
      const pauseStall = vi.fn();
      const resumeStall = vi.fn();

      mockInternalClient.post.mockImplementation(async (url: string) => {
        if (url.endsWith('/batch-presign-upload')) {
          return {
            folderKey: 'media/item-1/',
            nodeId: 'node-a',
            expiresAt: futureExpiry,
            urls: [
              {
                key: items[0].key,
                url: 'https://s3.local/put/part_0000.bin',
                expiresAt: futureExpiry,
              },
            ],
          };
        }
        return {
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          confirmed: true,
          confirmedCount: 1,
          totalFolderBytes: items[0].size,
          missingKeys: [],
        };
      });

      let callCount = 0;
      mockExternalFetch.mockImplementation(async (_url, init) => {
        callCount++;
        const buf = await drainWebBody(init?.body);
        attemptPayloads.push(buf.toString('utf-8'));
        if (callCount < 3) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return new Response(null, { status: 200 });
      });

      await service.uploadFolderBatch({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items,
        maxPutAttempts: 3,
        hooks: { pauseStall, resumeStall },
      });

      expect(callCount).toBe(3);
      expect(attemptPayloads).toEqual(['payload-0', 'payload-0', 'payload-0']);
      expect(pauseStall).toHaveBeenCalled();
      expect(resumeStall).toHaveBeenCalled();
    });

    it('should fail fast without retry on permanent 400 and abort sibling workers', async () => {
      const items = await createLocalItems(4);
      const futureExpiry = new Date(Date.now() + 3600_000).toISOString();

      mockInternalClient.post.mockResolvedValueOnce({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        expiresAt: futureExpiry,
        urls: items.map((item) => ({
          key: item.key,
          url: `https://s3.local/put/${encodeURIComponent(item.key)}`,
          expiresAt: futureExpiry,
        })),
      });

      let putAttempts = 0;
      mockExternalFetch.mockImplementation(async () => {
        putAttempts++;
        return new Response('Bad Request', { status: 400 });
      });

      await expect(
        service.uploadFolderBatch({
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          items,
          concurrency: 2,
          maxPutAttempts: 3,
        }),
      ).rejects.toThrow(StorageClientException);

      // Should not retry 400 up to 3 attempts per item
      expect(putAttempts).toBeLessThanOrEqual(2);
    });

    it('should classify expired 403 presigned URL as StorageConnectionException', async () => {
      const items = await createLocalItems(1);
      const pastExpiry = new Date(Date.now() - 60_000).toISOString();

      mockInternalClient.post.mockResolvedValueOnce({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        expiresAt: pastExpiry,
        urls: [
          {
            key: items[0].key,
            url: 'https://s3.local/put/expired',
            expiresAt: pastExpiry,
          },
        ],
      });

      mockExternalFetch.mockResolvedValueOnce(
        new Response('<Error><Message>Request has expired</Message></Error>', {
          status: 403,
        }),
      );

      await expect(
        service.uploadFolderBatch({
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          items,
        }),
      ).rejects.toThrow(StorageConnectionException);
    });

    it('should recover missingKeys returned by batchConfirmUpload within maxConfirmRounds', async () => {
      const items = await createLocalItems(3);
      const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
      const presignKeysHistory: string[][] = [];
      let confirmRound = 0;

      mockInternalClient.post.mockImplementation(
        async (
          url: string,
          body: { items?: Array<{ key: string }>; keys?: string[] },
        ) => {
          if (url.endsWith('/batch-presign-upload')) {
            presignKeysHistory.push((body.items ?? []).map((i) => i.key));
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              expiresAt: futureExpiry,
              urls: (body.items ?? []).map((item) => ({
                key: item.key,
                url: `https://s3.local/put/${encodeURIComponent(item.key)}`,
                expiresAt: futureExpiry,
              })),
            };
          }
          if (url.endsWith('/batch-confirm')) {
            confirmRound++;
            if (confirmRound === 1) {
              return {
                folderKey: 'media/item-1/',
                nodeId: 'node-a',
                confirmed: false,
                confirmedCount: 2,
                totalFolderBytes: 18,
                missingKeys: [items[1].key],
              };
            }
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              confirmed: true,
              confirmedCount: 3,
              totalFolderBytes: 27,
              missingKeys: [],
            };
          }
          throw new Error(`Unexpected URL ${url}`);
        },
      );

      mockExternalFetch.mockImplementation(async (_url, init) => {
        await drainWebBody(init?.body);
        return new Response(null, { status: 200 });
      });

      const res = await service.uploadFolderBatch({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items,
        maxConfirmRounds: 2,
      });

      expect(res.uploadedCount).toBe(3);
      expect(res.totalFolderBytes).toBe(27);
      expect(confirmRound).toBe(2);
      expect(presignKeysHistory).toEqual([
        items.map((i) => i.key),
        [items[1].key],
      ]);
    });

    it('should throw StorageConnectionException when missingKeys persist after maxConfirmRounds', async () => {
      const items = await createLocalItems(2);
      const futureExpiry = new Date(Date.now() + 3600_000).toISOString();

      mockInternalClient.post.mockImplementation(
        async (url: string, body: { items?: Array<{ key: string }> }) => {
          if (url.endsWith('/batch-presign-upload')) {
            return {
              folderKey: 'media/item-1/',
              nodeId: 'node-a',
              expiresAt: futureExpiry,
              urls: (body.items ?? []).map((item) => ({
                key: item.key,
                url: `https://s3.local/put/${encodeURIComponent(item.key)}`,
                expiresAt: futureExpiry,
              })),
            };
          }
          return {
            folderKey: 'media/item-1/',
            nodeId: 'node-a',
            confirmed: false,
            confirmedCount: 1,
            totalFolderBytes: 9,
            missingKeys: [items[0].key],
          };
        },
      );

      mockExternalFetch.mockImplementation(async (_url, init) => {
        await drainWebBody(init?.body);
        return new Response(null, { status: 200 });
      });

      await expect(
        service.uploadFolderBatch({
          folderKey: 'media/item-1/',
          nodeId: 'node-a',
          items,
          maxConfirmRounds: 1,
        }),
      ).rejects.toThrow(StorageConnectionException);
    });

    it('should abort immediately when hooks.signal is aborted', async () => {
      const items = await createLocalItems(2);
      const controller = new AbortController();
      controller.abort('cancelled by caller');

      const input: BatchUploadFolderInput = {
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items,
        hooks: { signal: controller.signal },
      };

      await expect(service.uploadFolderBatch(input)).rejects.toThrow(
        StorageConnectionException,
      );
      expect(mockInternalClient.post).not.toHaveBeenCalled();
    });

    it('MockStorageContract.uploadFolderBatch should resolve neutral totals and invoke beforeControlPlaneCall', async () => {
      const ops: string[] = [];
      const res = await MockStorageContract.uploadFolderBatch({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        items: [
          {
            key: 'media/item-1/part_0.bin',
            localPath: '/tmp/part_0.bin',
            size: 100,
            contentType: 'application/octet-stream',
          },
        ],
        finalSequentialItems: [
          {
            key: 'media/item-1/index.manifest',
            localPath: '/tmp/index.manifest',
            size: 50,
            contentType: 'text/plain',
          },
        ],
        hooks: {
          beforeControlPlaneCall: async (op) => {
            ops.push(op);
          },
        },
      });

      expect(res).toEqual({
        folderKey: 'media/item-1/',
        nodeId: 'node-a',
        uploadedCount: 2,
        totalFolderBytes: 150,
      });
      expect(ops).toEqual(['batchPresignUpload', 'batchConfirmUpload']);
    });
  });
});

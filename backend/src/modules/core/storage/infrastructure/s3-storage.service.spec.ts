import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { ConfigService } from '@nestjs/config';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  HttpException,
  HttpStatus,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Repository } from 'typeorm';
import { StoragePoolManagerPort } from '../application/ports/storage-pool-manager.port';
import { StorageNode } from '../domain/entities/storage-node.entity';
import { StorageObject } from '../domain/entities/storage.entity';
import { StorageObjectStatus } from '../domain/enums/storage-object-status.enum';
import {
  InvalidStorageInputException,
  StorageNodePinConflictException,
  StorageNodeQuotaExceededException,
  StorageNodeUnreachableException,
} from '../domain/exceptions';
import { S3StorageService } from './s3-storage.service';

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn(),
}));

describe('S3StorageService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSignedUrl).mockResolvedValue(
      'https://s3.local/mycast/videos/sample.mp4?X-Amz-Signature=abc',
    );
  });

  describe('getPresignedUploadUrl', () => {
    it('persists PENDING StorageObject and returns presigned upload URL with nodeId', async () => {
      const s3Client = { send: vi.fn() } as unknown as S3Client;
      const node = {
        nodeId: 'node-1',
        bucket: 'mycast-bucket',
      } as StorageNode;

      const pool = {
        selectNode: vi.fn().mockReturnValue(node),
        getClientForNode: vi.fn().mockReturnValue(s3Client),
        getHealthyClients: vi
          .fn()
          .mockReturnValue([
            { nodeId: 'node-1', client: s3Client, config: node },
          ]),
      } as unknown as StoragePoolManagerPort;

      const savedEntities: StorageObject[] = [];
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(null),
        save: vi.fn().mockImplementation(async (record: StorageObject) => {
          savedEntities.push(record);
          return record;
        }),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      const options = {
        expiresIn: 900,
        contentType: 'video/mp4',
        originalName: 'demo.mp4',
        contentLength: 2048,
      };
      const result = await service.getPresignedUploadUrl(
        'videos/vid-1/video',
        options,
      );

      expect(getSignedUrl).toHaveBeenCalledTimes(1);
      const [signedClient, signedCommand, signOpts] =
        vi.mocked(getSignedUrl).mock.calls[0];
      expect(signedClient).toBe(s3Client);
      expect(signedCommand).toBeInstanceOf(PutObjectCommand);
      expect(signOpts).toEqual({ expiresIn: 900 });

      expect(savedEntities).toHaveLength(1);
      expect(savedEntities[0]).toMatchObject({
        storageKey: 'videos/vid-1/video',
        originName: 'demo.mp4',
        bucket: 'mycast-bucket',
        contentType: 'video/mp4',
        size: '2048',
        storageNodeId: 'node-1',
        status: StorageObjectStatus.PENDING,
      });

      expect(result).toEqual({
        storageId: 'videos/vid-1/video',
        key: 'videos/vid-1/video',
        url: 'https://s3.local/mycast/videos/sample.mp4?X-Amz-Signature=abc',
        nodeId: 'node-1',
        options,
      });
    });

    it('upserts existing StorageObject back to PENDING with default expiresIn 3600', async () => {
      const s3Client = { send: vi.fn() } as unknown as S3Client;
      const existing = StorageObject.create({
        storageKey: 'videos/vid-1/video',
        originName: 'old.mp4',
        bucket: 'old-bucket',
        contentType: 'video/mp4',
        etag: 'stale-etag',
        storageNodeId: 'node-old',
        status: StorageObjectStatus.FAILED,
      });

      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(existing),
        save: vi
          .fn()
          .mockImplementation(async (record: StorageObject) => record),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        s3Client,
        'direct-bucket',
        storageRepo,
      );

      const result = await service.getPresignedUploadUrl('videos/vid-1/video', {
        contentType: 'video/webm',
        originalName: 'retry.webm',
        contentLength: 4096,
      });

      expect(vi.mocked(getSignedUrl).mock.calls[0][2]).toEqual({
        expiresIn: 3600,
      });
      expect(existing.status).toBe(StorageObjectStatus.PENDING);
      expect(existing.originName).toBe('retry.webm');
      expect(existing.bucket).toBe('direct-bucket');
      expect(existing.contentType).toBe('video/webm');
      expect(existing.size).toBe('4096');
      expect(existing.etag).toBeUndefined();
      expect(existing.storageNodeId).toBeNull();
      expect(result).toEqual({
        storageId: 'videos/vid-1/video',
        key: 'videos/vid-1/video',
        url: 'https://s3.local/mycast/videos/sample.mp4?X-Amz-Signature=abc',
        options: {
          contentType: 'video/webm',
          originalName: 'retry.webm',
          contentLength: 4096,
        },
      });
    });

    it('throws 507 INSUFFICIENT_STORAGE when no healthy storage node is available', async () => {
      const pool = {
        selectNode: vi.fn(() => {
          throw new Error('No healthy active storage nodes are available');
        }),
        getHealthyClients: vi.fn().mockReturnValue([]),
      } as unknown as StoragePoolManagerPort;

      const storageRepo = {
        findOne: vi.fn(),
        save: vi.fn(),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      await expect(
        service.getPresignedUploadUrl('videos/vid-1/video'),
      ).rejects.toMatchObject({
        status: HttpStatus.INSUFFICIENT_STORAGE,
        message: 'No active storage node available to accept upload',
      });
      await expect(
        service.getPresignedUploadUrl('videos/vid-1/video'),
      ).rejects.toBeInstanceOf(HttpException);
      expect(storageRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('folder pinning and deletion', () => {
    const folder = 'videos/123e4567-e89b-42d3-a456-426614174000/';
    const makeRow = (
      storageKey = folder,
      storageNodeId: string | null = 'node-1',
    ) =>
      StorageObject.create({
        storageKey,
        bucket: 'bucket',
        storageNodeId,
        status: StorageObjectStatus.PENDING,
      });
    const makePool = (client: S3Client) =>
      ({
        selectNode: vi.fn().mockReturnValue({
          nodeId: 'node-1',
          bucket: 'bucket',
          quotaBytes: '100000',
          usedBytes: '0',
        }),
        selectNodeForSize: vi.fn().mockReturnValue({
          nodeId: 'node-1',
          bucket: 'bucket',
          quotaBytes: '100000',
          usedBytes: '0',
        }),
        getNodeConfig: vi
          .fn()
          .mockReturnValue({ nodeId: 'node-1', bucket: 'bucket' }),
        getClientForNode: vi.fn().mockReturnValue(client),
        getHealthyClients: vi.fn().mockReturnValue([
          {
            nodeId: 'node-1',
            client,
            config: { nodeId: 'node-1', bucket: 'bucket' },
          },
        ]),
        updateCachedUsedBytes: vi.fn(),
      }) as unknown as StoragePoolManagerPort;

    it('pins one folder row and fails fast when pinned node is unhealthy', async () => {
      const client = { send: vi.fn() } as unknown as S3Client;
      const pool = makePool(client);
      const builder = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orIgnore: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({}),
      };
      const repo = {
        findOne: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue(makeRow()),
        createQueryBuilder: vi.fn().mockReturnValue(builder),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(undefined, undefined, repo, pool);
      const result = await service.getPresignedUploadUrl(`${folder}video.mp4`, {
        folderKey: folder,
        contentLength: 25,
      });
      expect(result.nodeId).toBe('node-1');
      expect(builder.values).toHaveBeenCalledWith(
        expect.objectContaining({
          storageKey: folder,
          storageNodeId: 'node-1',
        }),
      );
      pool.getNodeConfig = vi.fn(() => {
        throw new Error('unhealthy');
      });
      await expect(
        service.getPresignedUploadUrl(`${folder}thumb.png`, {
          folderKey: folder,
          nodeId: 'node-1',
        }),
      ).rejects.toThrow();
      expect(pool.selectNodeForSize).toHaveBeenCalledTimes(1);
    });

    it('concurrent presigns use database winning pin and reject explicit losing node', async () => {
      const client1 = { send: vi.fn() } as unknown as S3Client;
      const client2 = { send: vi.fn() } as unknown as S3Client;
      let winner: StorageObject | null = null;
      const builder = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockImplementation((row) => {
          if (!winner) winner = row;
          return builder;
        }),
        orIgnore: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({}),
      };
      const repo = {
        findOne: vi.fn().mockImplementation(async () => winner),
        createQueryBuilder: vi.fn().mockReturnValue(builder),
      } as unknown as Repository<StorageObject>;
      const pool = {
        selectNodeForSize: vi
          .fn()
          .mockReturnValueOnce({ nodeId: 'node-1', bucket: 'bucket' })
          .mockReturnValueOnce({ nodeId: 'node-2', bucket: 'bucket' }),
        getNodeConfig: vi.fn((id) => ({ nodeId: id, bucket: 'bucket' })),
        getClientForNode: vi.fn((id) => (id === 'node-1' ? client1 : client2)),
      } as unknown as StoragePoolManagerPort;
      const service = new S3StorageService(undefined, undefined, repo, pool);
      const results = await Promise.all([
        service.getPresignedUploadUrl(`${folder}one.mp4`, {
          folderKey: folder,
        }),
        service.getPresignedUploadUrl(`${folder}two.mp4`, {
          folderKey: folder,
        }),
      ]);
      expect(results.map((result) => result.nodeId)).toEqual([
        'node-1',
        'node-1',
      ]);
      expect(builder.execute).toHaveBeenCalledTimes(2);
      await expect(
        service.getPresignedUploadUrl(`${folder}three.mp4`, {
          folderKey: folder,
          nodeId: 'node-2',
        }),
      ).rejects.toThrow();
    });

    it('confirms uploaded folder rows, checks required keys, and syncs node bytes', async () => {
      const client = {
        send: vi.fn().mockResolvedValue({
          Contents: [
            { Key: `${folder}video.mp4`, Size: 200 },
            { Key: `${folder}thumbnail.png`, Size: 10 },
          ],
          IsTruncated: false,
        }),
      } as unknown as S3Client;
      const row = makeRow();
      const repo = {
        findOne: vi.fn().mockResolvedValue(row),
        save: vi.fn(async (value) => value),
      } as unknown as Repository<StorageObject>;
      const nodes = { syncUsedBytes: vi.fn().mockResolvedValue(210) } as never;
      const pool = makePool(client);
      const service = new S3StorageService(
        undefined,
        undefined,
        repo,
        pool,
        nodes,
      );
      await expect(
        service.confirmFolderUpload({
          folderKey: folder,
          requiredKeys: [`${folder}video.mp4`, `${folder}thumbnail.png`],
        }),
      ).resolves.toMatchObject({ nodeId: 'node-1', totalBytes: 210 });
      expect(row).toMatchObject({
        storageKey: folder,
        status: StorageObjectStatus.READY,
        size: '210',
      });
      expect(nodes.syncUsedBytes).toHaveBeenCalledWith('node-1');
      await expect(
        service.confirmFolderUpload({
          folderKey: folder,
          requiredKeys: [`${folder}missing.mp4`],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects a required upload key missing from the pinned node', async () => {
      const client = {
        send: vi.fn().mockResolvedValue({
          Contents: [{ Key: `${folder}other.mp4`, Size: 20 }],
          IsTruncated: false,
        }),
      } as unknown as S3Client;
      const repo = {
        findOne: vi.fn().mockResolvedValue(makeRow()),
        save: vi.fn(),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        repo,
        makePool(client),
      );
      await expect(
        service.confirmFolderUpload({
          folderKey: folder,
          requiredKeys: [`${folder}missing.mp4`],
        }),
      ).rejects.toThrow(NotFoundException);
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('rejects quota-exceeding upload before signing or persisting', async () => {
      const client = { send: vi.fn() } as unknown as S3Client;
      const pool = makePool(client);
      pool.selectNodeForSize = vi.fn(() => {
        throw new Error('quota');
      });
      const repo = {
        findOne: vi.fn().mockResolvedValue(null),
        save: vi.fn(),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(undefined, undefined, repo, pool);
      await expect(
        service.getPresignedUploadUrl(`${folder}video.mp4`, {
          folderKey: folder,
          contentLength: 500,
        }),
      ).rejects.toThrow(HttpException);
      expect(getSignedUrl).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
    });

    it('deletes a registered file key and treats repeated delete as idempotent', async () => {
      const client = {
        send: vi.fn().mockResolvedValue({}),
      } as unknown as S3Client;
      const row = makeRow(`${folder}video.mp4`);
      const repo = {
        find: vi.fn().mockResolvedValue([row]),
        delete: vi.fn().mockResolvedValue({ affected: 1 }),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        repo,
        makePool(client),
      );
      await service.delete(`${folder}video.mp4`);
      expect(client.send).toHaveBeenCalledOnce();
      expect(client.send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
      expect(repo.delete).toHaveBeenCalledWith({
        storageKey: `${folder}video.mp4`,
      });
      repo.find = vi.fn().mockResolvedValue([]);
      await expect(
        service.delete(`${folder}video.mp4`),
      ).resolves.toBeUndefined();
      expect(client.send).toHaveBeenCalledOnce();
    });

    it('deletes file key idempotently when DB row is absent', async () => {
      const repo = {
        find: vi.fn().mockResolvedValue([]),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(undefined, undefined, repo);
      await expect(
        service.delete(`${folder}video.mp4`),
      ).resolves.toBeUndefined();
    });

    it('paginates folder deletion in batches no larger than 1000 and retries partial errors', async () => {
      const first = Array.from({ length: 1001 }, (_, index) => ({
        Key: `${folder}${index}`,
      }));
      const send = vi
        .fn()
        .mockResolvedValueOnce({
          Contents: first,
          IsTruncated: true,
          NextContinuationToken: 'next',
        })
        .mockResolvedValueOnce({ Errors: [{ Key: `${folder}0` }] })
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({
          Contents: [{ Key: `${folder}last` }],
          IsTruncated: false,
        })
        .mockResolvedValueOnce({});
      const client = { send } as unknown as S3Client;
      const row = makeRow();
      const builder = {
        delete: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        execute: vi.fn(),
      };
      const repo = {
        find: vi.fn().mockResolvedValue([row]),
        createQueryBuilder: vi.fn().mockReturnValue(builder),
      } as unknown as Repository<StorageObject>;
      const nodes = { syncUsedBytes: vi.fn().mockResolvedValue(0) } as never;
      const service = new S3StorageService(
        undefined,
        undefined,
        repo,
        makePool(client),
        nodes,
      );
      await service.delete(folder);
      const deleteCalls = send.mock.calls
        .map(([command]) => command)
        .filter((command) => command instanceof DeleteObjectsCommand);
      expect(deleteCalls).toHaveLength(4);
      expect(
        deleteCalls.every(
          (command) => command.input.Delete?.Objects?.length <= 1000,
        ),
      ).toBe(true);
      expect(deleteCalls[0].input.Delete?.Objects).toHaveLength(1000);
      expect(deleteCalls[1].input.Delete?.Objects).toHaveLength(1);
      expect(builder.execute).toHaveBeenCalledOnce();
      expect(nodes.syncUsedBytes).toHaveBeenCalledWith('node-1');
    });

    it.each(['/', 'media/', '../bad/', 'single/'])(
      'rejects dangerous folder prefix %s before querying storage',
      async (prefix) => {
        const repo = { find: vi.fn() } as unknown as Repository<StorageObject>;
        await expect(
          new S3StorageService(undefined, undefined, repo).delete(prefix),
        ).rejects.toThrow();
        expect(repo.find).not.toHaveBeenCalled();
      },
    );
  });

  describe('updateStorageEntityStatus', () => {
    it('updates status and returns StorageUploadResult when S3 client/pool is unconfigured', async () => {
      const entity = StorageObject.create({
        storageKey: 'videos/sample.mp4',
        originName: 'sample.mp4',
        bucket: 'mycast',
        etag: 'etag-123',
        status: StorageObjectStatus.PENDING,
      });

      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(entity),
        save: vi
          .fn()
          .mockImplementation(async (record: StorageObject) => record),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(undefined, undefined, storageRepo);

      const result = await service.updateStorageEntityStatus(
        'videos/sample.mp4',
        StorageObjectStatus.READY,
      );

      expect(storageRepo.findOne).toHaveBeenCalledWith({
        where: { storageKey: 'videos/sample.mp4' },
      });
      expect(entity.status).toBe(StorageObjectStatus.READY);
      expect(storageRepo.save).toHaveBeenCalledWith(entity);
      expect(result).toEqual({
        storageId: 'videos/sample.mp4',
        key: 'videos/sample.mp4',
        etag: 'etag-123',
        originalName: 'sample.mp4',
      });
    });

    it('verifies S3 object with HeadObjectCommand and backfills etag & size on READY', async () => {
      const entity = StorageObject.create({
        storageKey: 'videos/vid-1/video',
        originName: 'sample.mp4',
        bucket: 'mycast-bucket',
        storageNodeId: 'node-1',
        status: StorageObjectStatus.PENDING,
      });

      const s3Send = vi.fn().mockResolvedValue({
        ETag: '"etag-from-s3"',
        ContentLength: 5242880,
      });
      const s3Client = { send: s3Send } as unknown as S3Client;
      const node = {
        nodeId: 'node-1',
        bucket: 'mycast-bucket',
      } as StorageNode;
      const pool = {
        getHealthyClients: vi
          .fn()
          .mockReturnValue([
            { nodeId: 'node-1', client: s3Client, config: node },
          ]),
        getClientForNode: vi.fn().mockReturnValue(s3Client),
      } as unknown as StoragePoolManagerPort;

      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(entity),
        save: vi
          .fn()
          .mockImplementation(async (record: StorageObject) => record),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      const result = await service.updateStorageEntityStatus(
        'videos/vid-1/video',
        StorageObjectStatus.READY,
      );

      expect(s3Send).toHaveBeenCalledTimes(1);
      expect(s3Send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
      expect(entity.status).toBe(StorageObjectStatus.READY);
      expect(entity.etag).toBe('etag-from-s3');
      expect(entity.size).toBe('5242880');
      expect(storageRepo.save).toHaveBeenCalledWith(entity);
      expect(result).toEqual({
        storageId: 'videos/vid-1/video',
        key: 'videos/vid-1/video',
        etag: 'etag-from-s3',
        originalName: 'sample.mp4',
        nodeId: 'node-1',
      });
    });

    it('throws NotFoundException when S3 HeadObjectCommand returns 404 NotFound on READY', async () => {
      const entity = StorageObject.create({
        storageKey: 'videos/vid-missing/video',
        originName: 'missing.mp4',
        bucket: 'mycast-bucket',
        storageNodeId: 'node-1',
        status: StorageObjectStatus.PENDING,
      });

      const notFoundError = Object.assign(new Error('NotFound'), {
        name: 'NotFound',
        $metadata: { httpStatusCode: 404 },
      });
      const s3Client = {
        send: vi.fn().mockRejectedValue(notFoundError),
      } as unknown as S3Client;
      const node = {
        nodeId: 'node-1',
        bucket: 'mycast-bucket',
      } as StorageNode;
      const pool = {
        getHealthyClients: vi
          .fn()
          .mockReturnValue([
            { nodeId: 'node-1', client: s3Client, config: node },
          ]),
        getClientForNode: vi.fn().mockReturnValue(s3Client),
      } as unknown as StoragePoolManagerPort;

      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(entity),
        save: vi.fn(),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      await expect(
        service.updateStorageEntityStatus(
          'videos/vid-missing/video',
          StorageObjectStatus.READY,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(storageRepo.save).not.toHaveBeenCalled();
    });

    it('throws PayloadTooLargeException when S3 object exceeds 104_857_600 bytes on READY', async () => {
      const entity = StorageObject.create({
        storageKey: 'videos/vid-huge/video',
        originName: 'huge.mp4',
        bucket: 'mycast-bucket',
        status: StorageObjectStatus.PENDING,
      });

      const s3Client = {
        send: vi.fn().mockResolvedValue({
          ETag: '"huge-etag"',
          ContentLength: 104_857_601,
        }),
      } as unknown as S3Client;

      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(entity),
        save: vi.fn(),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        s3Client,
        'mycast-bucket',
        storageRepo,
      );

      await expect(
        service.updateStorageEntityStatus(
          'videos/vid-huge/video',
          StorageObjectStatus.READY,
        ),
      ).rejects.toThrow(PayloadTooLargeException);
      expect(storageRepo.save).not.toHaveBeenCalled();
    });

    it('updates status to FAILED without calling HeadObjectCommand and preserves nodeId', async () => {
      const entity = StorageObject.create({
        storageKey: 'videos/vid-fail/video',
        originName: 'fail.mp4',
        bucket: 'mycast-bucket',
        etag: 'etag-999',
        storageNodeId: 'node-2',
        status: StorageObjectStatus.READY,
      });

      const s3Send = vi.fn();
      const s3Client = { send: s3Send } as unknown as S3Client;

      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(entity),
        save: vi
          .fn()
          .mockImplementation(async (record: StorageObject) => record),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        s3Client,
        'mycast-bucket',
        storageRepo,
      );

      const result = await service.updateStorageEntityStatus(
        'videos/vid-fail/video',
        StorageObjectStatus.FAILED,
      );

      expect(s3Send).not.toHaveBeenCalled();
      expect(entity.status).toBe(StorageObjectStatus.FAILED);
      expect(storageRepo.save).toHaveBeenCalledWith(entity);
      expect(result).toEqual({
        storageId: 'videos/vid-fail/video',
        key: 'videos/vid-fail/video',
        etag: 'etag-999',
        originalName: 'fail.mp4',
        nodeId: 'node-2',
      });
    });

    it('throws NotFoundException when storageKey does not exist', async () => {
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(null),
        save: vi.fn(),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(undefined, undefined, storageRepo);

      await expect(
        service.updateStorageEntityStatus(
          'missing-key',
          StorageObjectStatus.FAILED,
        ),
      ).rejects.toThrow(NotFoundException);
      expect(storageRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('internal batch operations & longest ancestor resolution', () => {
    const folderKey = 'media/item-1/';

    const makePool = (
      client: S3Client,
      nodeOverrides?: Partial<StorageNode>,
    ) => {
      const config = {
        nodeId: 'node-1',
        bucket: 'mycast-bucket',
        quotaBytes: '1000000',
        usedBytes: '0',
        ...nodeOverrides,
      } as StorageNode;
      return {
        selectNode: vi.fn().mockReturnValue(config),
        selectNodeForSize: vi.fn().mockReturnValue(config),
        getNodeConfig: vi.fn().mockReturnValue(config),
        getClientForNode: vi.fn().mockReturnValue(client),
        getHealthyClients: vi
          .fn()
          .mockReturnValue([{ nodeId: config.nodeId, client, config }]),
        updateCachedUsedBytes: vi.fn(),
      } as unknown as StoragePoolManagerPort;
    };

    it('resolveStorageNode uses longest ancestor folder prefix match for any domain', async () => {
      const client1 = { send: vi.fn() } as unknown as S3Client;
      const client2 = { send: vi.fn() } as unknown as S3Client;
      const pool = {
        getNodeConfig: vi.fn((nodeId: string) => ({
          nodeId,
          bucket: `bucket-${nodeId}`,
        })),
        getClientForNode: vi.fn((nodeId: string) =>
          nodeId === 'node-2' ? client2 : client1,
        ),
        getHealthyClients: vi.fn().mockReturnValue([]),
      } as unknown as StoragePoolManagerPort;
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(null),
        find: vi.fn().mockResolvedValue([
          StorageObject.create({
            storageKey: 'podcasts/pod-1/',
            bucket: 'bucket-node-1',
            storageNodeId: 'node-1',
          }),
          StorageObject.create({
            storageKey: 'podcasts/pod-1/episodes/ep-1/',
            bucket: 'bucket-node-2',
            storageNodeId: 'node-2',
          }),
        ]),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      await service.getPresignedDownloadUrl(
        'podcasts/pod-1/episodes/ep-1/segments/001.bin',
        300,
      );

      expect(storageRepo.find).toHaveBeenCalledWith({
        where: [
          { storageKey: 'podcasts/pod-1/episodes/ep-1/segments/' },
          { storageKey: 'podcasts/pod-1/episodes/ep-1/' },
          { storageKey: 'podcasts/pod-1/episodes/' },
          { storageKey: 'podcasts/pod-1/' },
        ],
      });
      expect(pool.getClientForNode).toHaveBeenCalledWith('node-2');
    });

    it('batchPresignUpload signs PutObjectCommand without ContentType using 900s default TTL', async () => {
      const client = { send: vi.fn() } as unknown as S3Client;
      const pool = makePool(client);
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(
          StorageObject.create({
            storageKey: folderKey,
            bucket: 'mycast-bucket',
            storageNodeId: 'node-1',
            status: StorageObjectStatus.READY,
          }),
        ),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      const res = await service.batchPresignUpload({
        folderKey,
        nodeId: 'node-1',
        items: [
          { key: `${folderKey}renditions/master.m3u8`, size: 120 },
          { key: `${folderKey}renditions/720p/seg_001.ts`, size: 4096 },
        ],
      });

      expect(res.folderKey).toBe(folderKey);
      expect(res.nodeId).toBe('node-1');
      expect(res.urls).toHaveLength(2);
      expect(getSignedUrl).toHaveBeenCalledTimes(2);
      for (const call of vi.mocked(getSignedUrl).mock.calls) {
        const cmd = call[1] as PutObjectCommand;
        expect(cmd).toBeInstanceOf(PutObjectCommand);
        expect(cmd.input.ContentType).toBeUndefined();
        expect(call[2]).toEqual({ expiresIn: 900 });
      }
    });

    it('batchPresignUpload enforces 1000 item cap, 413 size limit, quota (507), pin conflict (409), and unhealthy node (502)', async () => {
      const client = { send: vi.fn() } as unknown as S3Client;
      const pool = makePool(client, { quotaBytes: '500', usedBytes: '450' });
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(null),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      // > 1000 items -> 400
      const tooMany = Array.from({ length: 1001 }, (_, i) => ({
        key: `${folderKey}renditions/seg_${i}.ts`,
        size: 10,
      }));
      await expect(
        service.batchPresignUpload({
          folderKey,
          nodeId: 'node-1',
          items: tooMany,
        }),
      ).rejects.toThrow(InvalidStorageInputException);

      // > 104_857_600 bytes -> 413 PayloadTooLargeException
      await expect(
        service.batchPresignUpload({
          folderKey,
          nodeId: 'node-1',
          items: [{ key: `${folderKey}renditions/huge.ts`, size: 104_857_601 }],
        }),
      ).rejects.toThrow(PayloadTooLargeException);

      // Quota exceeded -> 507
      await expect(
        service.batchPresignUpload({
          folderKey,
          nodeId: 'node-1',
          items: [{ key: `${folderKey}renditions/seg_1.ts`, size: 100 }],
        }),
      ).rejects.toThrow(StorageNodeQuotaExceededException);

      // Pin conflict -> 409
      storageRepo.findOne = vi.fn().mockResolvedValue(
        StorageObject.create({
          storageKey: folderKey,
          bucket: 'mycast-bucket',
          storageNodeId: 'node-2',
        }),
      );
      await expect(
        service.batchPresignUpload({
          folderKey,
          nodeId: 'node-1',
          items: [{ key: `${folderKey}renditions/seg_1.ts`, size: 10 }],
        }),
      ).rejects.toThrow(StorageNodePinConflictException);

      // Unhealthy node -> 502
      storageRepo.findOne = vi.fn().mockResolvedValue(null);
      pool.getNodeConfig = vi.fn(() => {
        throw new StorageNodeUnreachableException('unhealthy');
      });
      await expect(
        service.batchPresignUpload({
          folderKey,
          nodeId: 'node-1',
          items: [{ key: `${folderKey}renditions/seg_1.ts`, size: 10 }],
        }),
      ).rejects.toThrow(StorageNodeUnreachableException);
    });

    it('batchConfirmUpload diffs missingKeys, upserts folder row via ON CONFLICT DO UPDATE, rejects >100MB objects, and syncs usedBytes', async () => {
      const folderRow = StorageObject.create({
        storageKey: folderKey,
        bucket: 'mycast-bucket',
        storageNodeId: 'node-1',
        status: StorageObjectStatus.PENDING,
      });
      const builder = {
        insert: vi.fn().mockReturnThis(),
        into: vi.fn().mockReturnThis(),
        values: vi.fn().mockReturnThis(),
        orUpdate: vi.fn().mockReturnThis(),
        execute: vi.fn().mockResolvedValue({}),
      };
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(folderRow),
        createQueryBuilder: vi.fn().mockReturnValue(builder),
      } as unknown as Repository<StorageObject>;
      const nodes = { syncUsedBytes: vi.fn().mockResolvedValue(1500) } as never;

      // Missing key case
      const clientMissing = {
        send: vi.fn().mockResolvedValue({
          Contents: [{ Key: `${folderKey}renditions/master.m3u8`, Size: 100 }],
          IsTruncated: false,
        }),
      } as unknown as S3Client;
      const serviceMissing = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        makePool(clientMissing),
        nodes,
      );
      const missingRes = await serviceMissing.batchConfirmUpload({
        folderKey,
        nodeId: 'node-1',
        keys: [
          `${folderKey}renditions/master.m3u8`,
          `${folderKey}renditions/seg_001.ts`,
        ],
      });
      expect(missingRes).toEqual({
        folderKey,
        nodeId: 'node-1',
        confirmed: false,
        confirmedCount: 1,
        totalFolderBytes: 100,
        missingKeys: [`${folderKey}renditions/seg_001.ts`],
      });
      expect(builder.execute).not.toHaveBeenCalled();

      // Complete case with pagination
      const clientComplete = {
        send: vi
          .fn()
          .mockResolvedValueOnce({
            Contents: [
              { Key: `${folderKey}renditions/master.m3u8`, Size: 100 },
            ],
            IsTruncated: true,
            NextContinuationToken: 'page-2',
          })
          .mockResolvedValueOnce({
            Contents: [
              { Key: `${folderKey}renditions/seg_001.ts`, Size: 1400 },
            ],
            IsTruncated: false,
          }),
      } as unknown as S3Client;
      const poolComplete = makePool(clientComplete);
      const serviceComplete = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        poolComplete,
        nodes,
      );
      const completeRes = await serviceComplete.batchConfirmUpload({
        folderKey,
        nodeId: 'node-1',
        keys: [
          `${folderKey}renditions/master.m3u8`,
          `${folderKey}renditions/seg_001.ts`,
        ],
      });
      expect(completeRes).toEqual({
        folderKey,
        nodeId: 'node-1',
        confirmed: true,
        confirmedCount: 2,
        totalFolderBytes: 1500,
        missingKeys: [],
      });
      expect(builder.orUpdate).toHaveBeenCalledWith(
        ['size', 'status', 'bucket', 'storageNodeId'],
        ['storageKey'],
      );
      expect(builder.execute).toHaveBeenCalledTimes(1);
      expect(nodes.syncUsedBytes).toHaveBeenCalledWith('node-1');
      expect(poolComplete.updateCachedUsedBytes).toHaveBeenCalledWith(
        'node-1',
        1500,
      );

      // > 100MB object in S3 -> 413
      const clientHuge = {
        send: vi.fn().mockResolvedValue({
          Contents: [
            { Key: `${folderKey}renditions/huge.ts`, Size: 104_857_601 },
          ],
          IsTruncated: false,
        }),
      } as unknown as S3Client;
      const serviceHuge = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        makePool(clientHuge),
        nodes,
      );
      await expect(
        serviceHuge.batchConfirmUpload({
          folderKey,
          nodeId: 'node-1',
          keys: [`${folderKey}renditions/huge.ts`],
        }),
      ).rejects.toThrow(PayloadTooLargeException);
    });

    it('deleteFolderSubPrefixes deletes ONLY specified sub-prefixes and preserves root files and folder row', async () => {
      const folderRow = StorageObject.create({
        storageKey: folderKey,
        bucket: 'mycast-bucket',
        storageNodeId: 'node-1',
        size: '5000',
        status: StorageObjectStatus.READY,
      });
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(folderRow),
        save: vi.fn(async (entity: StorageObject) => entity),
        delete: vi.fn(),
      } as unknown as Repository<StorageObject>;
      const nodes = { syncUsedBytes: vi.fn().mockResolvedValue(1200) } as never;

      const deletedKeys: string[] = [];
      const client = {
        send: vi.fn().mockImplementation(async (cmd) => {
          if (cmd instanceof ListObjectsV2Command) {
            const prefix = cmd.input.Prefix ?? '';
            if (prefix === `${folderKey}renditions/`) {
              return {
                Contents: [
                  { Key: `${folderKey}renditions/master.m3u8`, Size: 200 },
                  { Key: `${folderKey}renditions/seg_001.ts`, Size: 2000 },
                ],
                IsTruncated: false,
              };
            }
            if (prefix === `${folderKey}sprites/`) {
              return {
                Contents: [{ Key: `${folderKey}sprites/sheet.jpg`, Size: 300 }],
                IsTruncated: false,
              };
            }
            if (prefix === folderKey) {
              return {
                Contents: [
                  { Key: `${folderKey}source.bin`, Size: 1000 },
                  { Key: `${folderKey}cover.png`, Size: 200 },
                ],
                IsTruncated: false,
              };
            }
            return { Contents: [], IsTruncated: false };
          }
          if (cmd instanceof DeleteObjectsCommand) {
            const objs = cmd.input.Delete?.Objects ?? [];
            deletedKeys.push(...objs.map((o) => o.Key!));
            return { Deleted: objs.map((o) => ({ Key: o.Key })) };
          }
          return {};
        }),
      } as unknown as S3Client;

      const pool = makePool(client);
      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
        nodes,
      );

      const res = await service.deleteFolderSubPrefixes({
        folderKey,
        nodeId: 'node-1',
        subPrefixes: ['renditions', 'sprites/', 'renditions/'],
      });

      expect(res).toEqual({
        folderKey,
        nodeId: 'node-1',
        deletedCount: 3,
        remainingFolderBytes: 1200,
      });
      expect(deletedKeys).toEqual([
        `${folderKey}renditions/master.m3u8`,
        `${folderKey}renditions/seg_001.ts`,
        `${folderKey}sprites/sheet.jpg`,
      ]);
      expect(deletedKeys).not.toContain(`${folderKey}source.bin`);
      expect(deletedKeys).not.toContain(`${folderKey}cover.png`);
      expect(storageRepo.delete).not.toHaveBeenCalled();
      expect(folderRow.size).toBe('1200');
      expect(storageRepo.save).toHaveBeenCalledWith(folderRow);
      expect(nodes.syncUsedBytes).toHaveBeenCalledWith('node-1');
      expect(pool.updateCachedUsedBytes).toHaveBeenCalledWith('node-1', 1200);
    });
  });

  describe('readObjectText', () => {
    it('reads UTF-8 text from internal S3Client stream', async () => {
      const internalClient = {
        send: vi.fn().mockResolvedValue({
          ContentLength: 11,
          Body: Readable.from([Buffer.from('hello '), Buffer.from('world')]),
        }),
      } as unknown as S3Client;
      const publicClient = { send: vi.fn() } as unknown as S3Client;
      const pool = {
        getNodeConfig: vi
          .fn()
          .mockReturnValue({ nodeId: 'node-1', bucket: 'my-bucket' }),
        getClientForNode: vi.fn().mockReturnValue(internalClient),
        getPublicClientForNode: vi.fn().mockReturnValue(publicClient),
      } as unknown as StoragePoolManagerPort;
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(
          StorageObject.create({
            storageKey: 'media/item-1/manifest.txt',
            bucket: 'my-bucket',
            storageNodeId: 'node-1',
            status: StorageObjectStatus.READY,
          }),
        ),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );
      const text = await service.readObjectText('media/item-1/manifest.txt');

      expect(text).toBe('hello world');
      expect(pool.getClientForNode).toHaveBeenCalledWith('node-1');
      expect(pool.getPublicClientForNode).not.toHaveBeenCalled();
      expect(internalClient.send).toHaveBeenCalledWith(
        expect.any(GetObjectCommand),
      );
    });

    it('throws PayloadTooLargeException when ContentLength or streamed bytes exceed maxBytes', async () => {
      const internalClient = {
        send: vi
          .fn()
          .mockResolvedValueOnce({
            ContentLength: 20,
            Body: Readable.from([Buffer.from('01234567890123456789')]),
          })
          .mockResolvedValueOnce({
            Body: Readable.from([
              Buffer.from('123456'),
              Buffer.from('789012'),
            ]),
          }),
      } as unknown as S3Client;
      const pool = {
        getNodeConfig: vi
          .fn()
          .mockReturnValue({ nodeId: 'node-1', bucket: 'my-bucket' }),
        getClientForNode: vi.fn().mockReturnValue(internalClient),
      } as unknown as StoragePoolManagerPort;
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(
          StorageObject.create({
            storageKey: 'media/item-1/large.txt',
            bucket: 'my-bucket',
            storageNodeId: 'node-1',
            status: StorageObjectStatus.READY,
          }),
        ),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      await expect(
        service.readObjectText('media/item-1/large.txt', 10),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
      await expect(
        service.readObjectText('media/item-1/large.txt', 10),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
    });

    it('maps S3 NoSuchKey / 404 to NotFoundException', async () => {
      const internalClient = {
        send: vi.fn().mockRejectedValue({
          name: 'NoSuchKey',
          $metadata: { httpStatusCode: 404 },
        }),
      } as unknown as S3Client;
      const pool = {
        getNodeConfig: vi
          .fn()
          .mockReturnValue({ nodeId: 'node-1', bucket: 'my-bucket' }),
        getClientForNode: vi.fn().mockReturnValue(internalClient),
      } as unknown as StoragePoolManagerPort;
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(
          StorageObject.create({
            storageKey: 'media/item-1/missing.txt',
            bucket: 'my-bucket',
            storageNodeId: 'node-1',
            status: StorageObjectStatus.READY,
          }),
        ),
      } as unknown as Repository<StorageObject>;

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );

      await expect(
        service.readObjectText('media/item-1/missing.txt'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getPublicPresignedDownloadUrl', () => {
    it('signs GetObjectCommand using publicClient and configured TTL', async () => {
      const internalClient = { send: vi.fn() } as unknown as S3Client;
      const publicClient = { send: vi.fn() } as unknown as S3Client;
      const pool = {
        getNodeConfig: vi
          .fn()
          .mockReturnValue({ nodeId: 'node-1', bucket: 'my-bucket' }),
        getClientForNode: vi.fn().mockReturnValue(internalClient),
        getPublicClientForNode: vi.fn().mockReturnValue(publicClient),
      } as unknown as StoragePoolManagerPort;
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(null),
        find: vi.fn().mockResolvedValue([
          StorageObject.create({
            storageKey: 'media/item-1/',
            bucket: 'my-bucket',
            storageNodeId: 'node-1',
            status: StorageObjectStatus.READY,
          }),
        ]),
      } as unknown as Repository<StorageObject>;
      const config = {
        get: vi.fn().mockReturnValue('1800'),
      } as unknown as ConfigService;

      vi.mocked(getSignedUrl).mockResolvedValue(
        'https://public-cdn.local/my-bucket/media/item-1/cover.jpg?X-Amz-SignedHeaders=host',
      );

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
        undefined,
        undefined,
        config,
      );

      const res = await service.getPublicPresignedDownloadUrl(
        'media/item-1/cover.jpg',
      );

      expect(pool.getPublicClientForNode).toHaveBeenCalledWith('node-1');
      expect(pool.getClientForNode).not.toHaveBeenCalled();
      expect(getSignedUrl).toHaveBeenCalledWith(
        publicClient,
        expect.any(GetObjectCommand),
        { expiresIn: 1800 },
      );
      expect(res).toEqual({
        storageId: 'media/item-1/cover.jpg',
        key: 'media/item-1/cover.jpg',
        url: 'https://public-cdn.local/my-bucket/media/item-1/cover.jpg?X-Amz-SignedHeaders=host',
        expiresIn: 1800,
      });
    });
  });

  describe('batchGetPublicPresignedDownloadUrls', () => {
    it('queries StorageObject once for 500 keys and signs in parallel with publicClient', async () => {
      const folderKey = 'media/123e4567-e89b-42d3-a456-426614174000/';
      const keys = Array.from(
        { length: 500 },
        (_, index) => `${folderKey}chunks/part_${index}.bin`,
      );
      const internalClient = { send: vi.fn() } as unknown as S3Client;
      const publicClient = { send: vi.fn() } as unknown as S3Client;
      const pool = {
        getNodeConfig: vi
          .fn()
          .mockReturnValue({ nodeId: 'node-1', bucket: 'my-bucket' }),
        getClientForNode: vi.fn().mockReturnValue(internalClient),
        getPublicClientForNode: vi.fn().mockReturnValue(publicClient),
      } as unknown as StoragePoolManagerPort;
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(
          StorageObject.create({
            storageKey: folderKey,
            bucket: 'my-bucket',
            storageNodeId: 'node-1',
            status: StorageObjectStatus.READY,
          }),
        ),
      } as unknown as Repository<StorageObject>;

      vi.mocked(getSignedUrl).mockImplementation(async (_client, command) => {
        const key = (command as GetObjectCommand).input.Key;
        return `https://public-cdn.local/my-bucket/${key}?X-Amz-Signature=sig`;
      });

      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
        pool,
      );
      const result = await service.batchGetPublicPresignedDownloadUrls({
        folderKey,
        keys: [...keys, keys[0]],
        expiresIn: 900,
      });

      expect(storageRepo.findOne).toHaveBeenCalledTimes(1);
      expect(storageRepo.findOne).toHaveBeenCalledWith({
        where: { storageKey: folderKey },
      });
      expect(pool.getPublicClientForNode).toHaveBeenCalledWith('node-1');
      expect(pool.getClientForNode).not.toHaveBeenCalled();
      expect(getSignedUrl).toHaveBeenCalledTimes(500);
      expect(result[keys[0]]).toBe(
        `https://public-cdn.local/my-bucket/${keys[0]}?X-Amz-Signature=sig`,
      );
      expect(result[keys[499]]).toBe(
        `https://public-cdn.local/my-bucket/${keys[499]}?X-Amz-Signature=sig`,
      );
    });

    it('rejects keys outside folderKey before querying database', async () => {
      const storageRepo = {
        findOne: vi.fn(),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
      );

      await expect(
        service.batchGetPublicPresignedDownloadUrls({
          folderKey: 'media/folder-a/',
          keys: ['media/folder-b/escape.bin'],
        }),
      ).rejects.toBeInstanceOf(InvalidStorageInputException);
      expect(storageRepo.findOne).not.toHaveBeenCalled();
    });

    it('returns empty map for empty keys and throws NotFoundException when folder is missing', async () => {
      const storageRepo = {
        findOne: vi.fn().mockResolvedValue(null),
      } as unknown as Repository<StorageObject>;
      const service = new S3StorageService(
        undefined,
        undefined,
        storageRepo,
      );

      await expect(
        service.batchGetPublicPresignedDownloadUrls({
          folderKey: 'media/folder-a/',
          keys: [],
        }),
      ).resolves.toEqual({});
      expect(storageRepo.findOne).not.toHaveBeenCalled();

      await expect(
        service.batchGetPublicPresignedDownloadUrls({
          folderKey: 'media/folder-a/',
          keys: ['media/folder-a/part_0.bin'],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});

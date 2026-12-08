import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { MessageEvent } from '@nestjs/common';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import {
  InboxServiceContract,
  QueueServiceContract,
} from '../../core/messaging';
import {
  DeleteStorageEvent,
  StorageObjectStatus,
  StoragePoolManagerPort,
} from '../../core/storage';
import { DeleteStorageHandler } from '../../core/storage/application/handlers/delete-storage.handler';
import { StorageObject } from '../../core/storage/domain/entities/storage.entity';
import { StorageKeyValidationPolicy } from '../../core/storage/domain/policies/storage-key-validation.policy';
import { StorageNodeRepository } from '../../core/storage/domain/repositories/storage-node.repository.interface';
import { StorageInternalController } from '../../core/storage/infrastructure/controllers/storage-internal.controller';
import { S3StorageService } from '../../core/storage/infrastructure/s3-storage.service';
import { VideoProcessCompletedHandler } from './application/handlers/video-process-completed.handler';
import { VideoProcessFailedHandler } from './application/handlers/video-process-failed.handler';
import { VideoStatusStreamService } from './application/services/video-status-stream.service';
import { VideoUploadService } from './application/services/video-upload.service';
import { Video } from './domain/entities/video.entity';
import { VideoProcessFailureStage } from './domain/enums/video-process-failure-stage.enum';
import { VideoStatus } from './domain/enums/video-status.enum';
import { VideoVisibility } from './domain/enums/video-visibility.enum';
import { VideoProcessCompletedEvent } from './domain/events/video-process-completed.event';
import { VideoUploadPolicy } from './domain/policies/video-upload.policy';
import { VideoStorageKeys } from './domain/value-objects/video-storage-keys.vo';
import { VideoProcessFailedConsumer } from './infra/listeners/video-process-failed.consumer';
import { VideoTranscodeDlqConsumer } from './infra/listeners/video-transcode-dlq.consumer';

interface InMemoryHarness {
  s3Objects: Map<string, number>;
  storageRows: Map<string, StorageObject>;
  videoRows: Map<string, Video>;
  nodeUsedBytes: Map<string, number>;
  publishedEvents: unknown[];
  storageInternalController: StorageInternalController;
  s3StorageService: S3StorageService;
  deleteStorageHandler: DeleteStorageHandler;
  videoUploadService: VideoUploadService;
  videoStatusStreamService: VideoStatusStreamService;
  videoProcessCompletedHandler: VideoProcessCompletedHandler;
  videoProcessFailedHandler: VideoProcessFailedHandler;
  videoProcessFailedConsumer: VideoProcessFailedConsumer;
  videoTranscodeDlqConsumer: VideoTranscodeDlqConsumer;
  drainDeleteStorageEvents: () => Promise<number>;
}

function createInMemoryHarness(): InMemoryHarness {
  const nodeId = 'node-1';
  const bucket = 'mycast-media';
  const s3Objects = new Map<string, number>();
  const storageRows = new Map<string, StorageObject>();
  const videoRows = new Map<string, Video>();
  const nodeUsedBytes = new Map<string, number>([[nodeId, 0]]);
  const publishedEvents: unknown[] = [];
  const inboxSeen = new Set<string>();

  const s3Client = new S3Client({
    region: 'us-east-1',
    endpoint: 'http://127.0.0.1:9000',
    credentials: { accessKeyId: 'test-access', secretAccessKey: 'test-secret' },
    forcePathStyle: true,
  });

  vi.spyOn(s3Client, 'send').mockImplementation((async (command: unknown) => {
    if (command instanceof PutObjectCommand) {
      const key = command.input.Key!;
      const body = command.input.Body;
      const size =
        typeof body === 'string'
          ? Buffer.byteLength(body)
          : Buffer.isBuffer(body)
            ? body.byteLength
            : Number(command.input.ContentLength ?? 100);
      s3Objects.set(key, size);
      return {};
    }

    if (command instanceof HeadObjectCommand) {
      const key = command.input.Key!;
      if (!s3Objects.has(key)) {
        const err = Object.assign(new Error('NotFound'), {
          name: 'NotFound',
          $metadata: { httpStatusCode: 404 },
        });
        throw err;
      }
      return { ContentLength: s3Objects.get(key)! };
    }

    if (command instanceof ListObjectsV2Command) {
      const prefix = command.input.Prefix ?? '';
      const contents = [...s3Objects.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([Key, Size]) => ({ Key, Size }));
      return {
        Contents: contents,
        IsTruncated: false,
      };
    }

    if (command instanceof DeleteObjectCommand) {
      s3Objects.delete(command.input.Key!);
      return {};
    }

    if (command instanceof DeleteObjectsCommand) {
      const objects = command.input.Delete?.Objects ?? [];
      const deleted: Array<{ Key: string }> = [];
      for (const item of objects) {
        if (item.Key) {
          s3Objects.delete(item.Key);
          deleted.push({ Key: item.Key });
        }
      }
      return { Deleted: deleted, Errors: [] };
    }

    throw new Error(`Unsupported S3 command: ${String(command)}`);
  }) as typeof s3Client.send);

  const storageRepo = {
    findOne: vi.fn(
      async ({ where }: { where: { storageKey: string } }) =>
        storageRows.get(where.storageKey) ?? null,
    ),
    find: vi.fn(
      async ({
        where,
      }: {
        where:
          | { storageKey: string | { _value?: string } }
          | Array<{ storageKey: string | { _value?: string } }>;
      }) => {
        const clauses = Array.isArray(where) ? where : [where];
        const results = new Map<string, StorageObject>();
        for (const clause of clauses) {
          const target = clause.storageKey;
          if (typeof target === 'string') {
            const found = storageRows.get(target);
            if (found) results.set(found.storageKey, found);
          } else if (
            target &&
            typeof target === 'object' &&
            '_value' in target
          ) {
            const rawLike = String(target._value ?? '').replace(/%$/, '');
            const prefix = rawLike.replace(/\\([%_\\])/g, '$1');
            for (const [key, row] of storageRows.entries()) {
              if (key.startsWith(prefix)) results.set(key, row);
            }
          }
        }
        return [...results.values()];
      },
    ),
    save: vi.fn(async (entity: StorageObject) => {
      storageRows.set(entity.storageKey, entity);
      return entity;
    }),
    delete: vi.fn(async ({ storageKey }: { storageKey: string }) => {
      const existed = storageRows.delete(storageKey);
      return { affected: existed ? 1 : 0 };
    }),
    createQueryBuilder: vi.fn(() => {
      let pendingEntity: StorageObject | null = null;
      let ignoreConflict = false;
      let deletePrefix: string | null = null;
      const qb = {
        insert: () => qb,
        into: () => qb,
        values: (entity: StorageObject) => {
          pendingEntity = entity;
          return qb;
        },
        orUpdate: () => qb,
        orIgnore: () => {
          ignoreConflict = true;
          return qb;
        },
        delete: () => qb,
        where: (_sql: string, params?: { prefix?: string; like?: string }) => {
          if (params?.prefix) {
            deletePrefix = params.prefix;
          }
          return qb;
        },
        execute: async () => {
          if (pendingEntity) {
            if (!ignoreConflict || !storageRows.has(pendingEntity.storageKey)) {
              storageRows.set(pendingEntity.storageKey, pendingEntity);
            }
            return { affected: 1 };
          }
          if (deletePrefix) {
            let affected = 0;
            for (const key of [...storageRows.keys()]) {
              if (key === deletePrefix || key.startsWith(deletePrefix)) {
                storageRows.delete(key);
                affected += 1;
              }
            }
            return { affected };
          }
          return { affected: 0 };
        },
      };
      return qb;
    }),
  } as unknown as Repository<StorageObject>;

  const nodeConfig = {
    nodeId,
    name: 'test-node',
    bucket,
    region: 'us-east-1',
    endpoint: 'http://127.0.0.1:9000',
    accessKey: 'test-access',
    secretKey: 'test-secret',
    quotaBytes: 10_000_000_000,
    usedBytes: 0,
    isActive: true,
    isHealthy: true,
  };

  const pool = {
    selectNode: () => ({
      ...nodeConfig,
      usedBytes: nodeUsedBytes.get(nodeId) ?? 0,
    }),
    selectNodeForSize: () => ({
      ...nodeConfig,
      usedBytes: nodeUsedBytes.get(nodeId) ?? 0,
    }),
    getNodeConfig: (id: string) =>
      id === nodeId
        ? { ...nodeConfig, usedBytes: nodeUsedBytes.get(nodeId) ?? 0 }
        : undefined,
    getClientForNode: (id: string) => {
      if (id !== nodeId) throw new Error(`Unknown node ${id}`);
      return s3Client;
    },
    getHealthyClients: () => [
      {
        nodeId,
        config: { ...nodeConfig, usedBytes: nodeUsedBytes.get(nodeId) ?? 0 },
        client: s3Client,
      },
    ],
    updateCachedUsedBytes: (id: string, usedBytes: number) => {
      nodeUsedBytes.set(id, usedBytes);
    },
  } as unknown as StoragePoolManagerPort;

  const nodeRepository = {
    syncUsedBytes: vi.fn(async (id: string) => {
      let total = 0;
      for (const row of storageRows.values()) {
        if (row.storageNodeId === id) {
          total += Number(row.size ?? 0);
        }
      }
      nodeUsedBytes.set(id, total);
      return total;
    }),
  } as unknown as StorageNodeRepository;

  const keyPolicy = new StorageKeyValidationPolicy();
  const configService = {
    get: vi.fn((key: string) => {
      if (key === 'STORAGE_BATCH_PRESIGN_MAX_ITEMS') return 1000;
      if (key === 'STORAGE_BATCH_CONFIRM_MAX_KEYS') return 5000;
      if (key === 'MAX_PRESIGNED_UPLOAD_BYTES') return 104_857_600;
      if (key === 'STORAGE_PRESIGN_UPLOAD_TTL_SECONDS') return 900;
      return undefined;
    }),
  } as unknown as ConfigService;

  const s3StorageService = new S3StorageService(
    s3Client,
    bucket,
    storageRepo,
    pool,
    nodeRepository,
    keyPolicy,
    configService,
  );

  const storageInternalController = new StorageInternalController(
    s3StorageService,
    s3StorageService,
    keyPolicy,
  );

  const deleteStorageHandler = new DeleteStorageHandler(s3StorageService);

  const videoRepo = {
    findOne: vi.fn(
      async ({ where }: { where: { videoId: string } }) =>
        videoRows.get(where.videoId) ?? null,
    ),
    save: vi.fn(async (video: Video) => {
      videoRows.set(video.videoId, video);
      return video;
    }),
    createQueryBuilder: vi.fn(() => {
      let updates: Record<string, unknown> = {};
      const params: Record<string, unknown> = {};
      const qb = {
        update: () => qb,
        set: (values: Record<string, unknown>) => {
          updates = values;
          return qb;
        },
        setParameter: (key: string, value: unknown) => {
          params[key] = value;
          return qb;
        },
        where: (_sql: string, p?: Record<string, unknown>) => {
          if (p) Object.assign(params, p);
          return qb;
        },
        andWhere: (_sql: string, p?: Record<string, unknown>) => {
          if (p) Object.assign(params, p);
          return qb;
        },
        execute: async () => {
          const targetId = params.videoId as string | undefined;
          const video = targetId ? videoRows.get(targetId) : undefined;
          if (!video) return { affected: 0 };

          if (
            params.authorId !== undefined &&
            video.authorId !== params.authorId
          ) {
            return { affected: 0 };
          }
          if (
            params.videoKey !== undefined &&
            video.videoFile !== params.videoKey
          ) {
            return { affected: 0 };
          }
          if (
            params.expectedStatus !== undefined &&
            video.videoStatus !== params.expectedStatus
          ) {
            return { affected: 0 };
          }
          if (
            Array.isArray(params.allowedStatuses) &&
            !params.allowedStatuses.includes(video.videoStatus)
          ) {
            return { affected: 0 };
          }

          for (const [k, v] of Object.entries(updates)) {
            if (typeof v === 'function' && k === 'thumbnail') {
              const current = (video.thumbnail ?? '').trim();
              if (!current && typeof params.thumbnailKey === 'string') {
                video.thumbnail = params.thumbnailKey;
              }
            } else {
              (video as unknown as Record<string, unknown>)[k] = v;
            }
          }
          videoRows.set(video.videoId, video);
          return { affected: 1 };
        },
      };
      return qb;
    }),
  } as unknown as Repository<Video>;

  const dataSource = {
    transaction: vi.fn(
      async <T>(run: (em: EntityManager) => Promise<T>): Promise<T> => {
        const em = {
          getRepository: (entity: unknown) => {
            if (entity === Video) return videoRepo;
            throw new Error(
              `Unexpected repository requested: ${String(entity)}`,
            );
          },
        } as unknown as EntityManager;
        return run(em);
      },
    ),
  } as unknown as DataSource;

  const queueService: QueueServiceContract = {
    publish: vi.fn(async (event: unknown) => {
      publishedEvents.push(event);
    }),
  } as unknown as QueueServiceContract;

  const inboxService: InboxServiceContract = {
    executeOnce: vi.fn(async (meta, event, handler) => {
      const dedupKey = `${meta.consumer}:${meta.eventId}`;
      if (inboxSeen.has(dedupKey)) return;
      inboxSeen.add(dedupKey);
      try {
        await handler.handle(event);
      } catch (err) {
        inboxSeen.delete(dedupKey);
        throw err;
      }
    }),
  } as unknown as InboxServiceContract;

  const videoStatusStreamService = new VideoStatusStreamService();
  const videoUploadService = new VideoUploadService(
    videoRepo,
    s3StorageService,
    queueService,
    dataSource,
    new VideoUploadPolicy(),
    videoStatusStreamService,
  );
  const videoProcessCompletedHandler = new VideoProcessCompletedHandler(
    videoRepo,
    videoStatusStreamService,
  );
  const videoProcessFailedHandler = new VideoProcessFailedHandler(
    videoRepo,
    queueService,
    dataSource,
    videoStatusStreamService,
  );
  const videoProcessFailedConsumer = new VideoProcessFailedConsumer(
    videoProcessFailedHandler,
    inboxService,
  );
  const videoTranscodeDlqConsumer = new VideoTranscodeDlqConsumer(
    videoProcessFailedHandler,
    inboxService,
  );

  const drainDeleteStorageEvents = async (): Promise<number> => {
    let handled = 0;
    for (let i = 0; i < publishedEvents.length; i++) {
      const evt = publishedEvents[i];
      if (evt instanceof DeleteStorageEvent) {
        publishedEvents.splice(i, 1);
        i -= 1;
        await deleteStorageHandler.handle(evt);
        handled += 1;
      }
    }
    return handled;
  };

  return {
    s3Objects,
    storageRows,
    videoRows,
    nodeUsedBytes,
    publishedEvents,
    storageInternalController,
    s3StorageService,
    deleteStorageHandler,
    videoUploadService,
    videoStatusStreamService,
    videoProcessCompletedHandler,
    videoProcessFailedHandler,
    videoProcessFailedConsumer,
    videoTranscodeDlqConsumer,
    drainDeleteStorageEvents,
  };
}

function collectSseEvents(
  streamService: VideoStatusStreamService,
  videoId: string,
  initialStatus: VideoStatus,
): { events: MessageEvent[]; unsubscribe: () => void } {
  const events: MessageEvent[] = [];
  const sub = streamService
    .createStream(videoId, { videoId, status: initialStatus })
    .subscribe((evt) => {
      events.push(evt);
    });
  return { events, unsubscribe: () => sub.unsubscribe() };
}

describe('Video Transcode Phase 1 Backend Cross-Module Integration', () => {
  it('1. delete-subprefixes on retry wipes hls/storyboard/previews/thumbnails while preserving source video & user thumbnail and recalculating bytes', async () => {
    const h = createInMemoryHarness();
    const authorId = randomUUID();

    const init = await h.videoUploadService.initiateUpload(authorId, {
      title: 'Retry Cleanup Test',
      description: 'desc',
      fileName: 'clip.mp4',
      contentType: 'video/mp4',
      fileSize: 5000,
      thumbnailFileName: 'cover.png',
      thumbnailContentType: 'image/png',
      thumbnailSize: 1000,
      videoConfig: { visibility: VideoVisibility.PUBLIC, allowComments: true },
    });

    const keys = VideoStorageKeys.for(init.videoId);
    h.s3Objects.set(keys.sourceVideoKey('.mp4'), 5000);
    h.s3Objects.set(keys.userThumbnailKey('.png'), 1000);
    await h.videoUploadService.completeUpload(authorId, {
      videoId: init.videoId,
    });

    // Simulate partial artifacts from an earlier failed attempt
    h.s3Objects.set(`${keys.folderKey}hls/720p/seg_000.ts`, 2000);
    h.s3Objects.set(`${keys.folderKey}hls/master.m3u8`, 300);
    h.s3Objects.set(`${keys.folderKey}storyboard/storyboard.vtt`, 200);
    h.s3Objects.set(`${keys.folderKey}previews/preview.mp4`, 1500);
    h.s3Objects.set(`${keys.folderKey}thumbnails/thumb_001.jpg`, 500);

    const res = await h.storageInternalController.deleteSubPrefixes({
      folderKey: keys.folderKey,
      nodeId: 'node-1',
      subPrefixes: [...VideoStorageKeys.TRANSCODE_ARTIFACT_SUBPREFIXES],
    });

    expect(res.deletedCount).toBe(5);
    expect(res.remainingFolderBytes).toBe(6000);
    expect(h.nodeUsedBytes.get('node-1')).toBe(6000);
    expect(h.storageRows.get(keys.folderKey)?.size).toBe('6000');

    // Source video & user thumbnail strictly preserved
    expect(h.s3Objects.has(keys.sourceVideoKey('.mp4'))).toBe(true);
    expect(h.s3Objects.has(keys.userThumbnailKey('.png'))).toBe(true);

    // Transcode artifact subprefixes wiped
    for (const key of h.s3Objects.keys()) {
      expect(key).not.toMatch(/\/(hls|storyboard|previews|thumbnails)\//);
    }
  });

  it('2. completion flow: batch-presign-upload -> batch-confirm -> VideoProcessCompletedHandler transitions to PROCESSED (preserving user thumbnail) + emits SSE completed', async () => {
    const h = createInMemoryHarness();
    const authorId = randomUUID();

    const init = await h.videoUploadService.initiateUpload(authorId, {
      title: 'Completion Flow Test',
      description: 'desc',
      fileName: 'movie.mp4',
      contentType: 'video/mp4',
      fileSize: 4000,
      thumbnailFileName: 'thumb.png',
      thumbnailContentType: 'image/png',
      thumbnailSize: 800,
      videoConfig: { visibility: VideoVisibility.PUBLIC, allowComments: true },
    });

    const keys = VideoStorageKeys.for(init.videoId);
    const sourceKey = keys.sourceVideoKey('.mp4');
    const userThumbKey = keys.userThumbnailKey('.png');
    h.s3Objects.set(sourceKey, 4000);
    h.s3Objects.set(userThumbKey, 800);
    await h.videoUploadService.completeUpload(authorId, {
      videoId: init.videoId,
    });

    const { events: sseEvents, unsubscribe } = collectSseEvents(
      h.videoStatusStreamService,
      init.videoId,
      VideoStatus.UPLOADED,
    );

    const artifactItems = [
      { key: `${keys.folderKey}hls/720p/playlist.m3u8`, size: 250 },
      { key: `${keys.folderKey}hls/master.m3u8`, size: 150 },
      { key: `${keys.folderKey}storyboard/storyboard.vtt`, size: 120 },
      { key: `${keys.folderKey}storyboard/sprite_000.jpg`, size: 900 },
      { key: `${keys.folderKey}previews/preview.mp4`, size: 1200 },
      { key: `${keys.folderKey}thumbnails/auto.jpg`, size: 400 },
    ];

    const presigned = await h.storageInternalController.batchPresignUpload({
      folderKey: keys.folderKey,
      nodeId: 'node-1',
      items: artifactItems,
    });
    expect(presigned.urls).toHaveLength(artifactItems.length);

    for (const item of artifactItems) {
      h.s3Objects.set(item.key, item.size);
    }

    const confirmed = await h.storageInternalController.batchConfirm({
      folderKey: keys.folderKey,
      nodeId: 'node-1',
      keys: artifactItems.map((i) => i.key),
    });

    expect(confirmed.confirmed).toBe(true);
    expect(confirmed.confirmedCount).toBe(6);
    expect(confirmed.missingKeys).toEqual([]);
    expect(confirmed.totalFolderBytes).toBe(7820);
    expect(h.storageRows.get(keys.folderKey)?.status).toBe(
      StorageObjectStatus.READY,
    );
    expect(h.nodeUsedBytes.get('node-1')).toBe(7820);

    await h.videoProcessCompletedHandler.handle(
      new VideoProcessCompletedEvent({
        videoId: init.videoId,
        authorId,
        videoKey: sourceKey,
        masterPlaylistKey: `${keys.folderKey}hls/master.m3u8`,
        thumbnailKey: `${keys.folderKey}thumbnails/auto.jpg`,
        storyboardVttKey: `${keys.folderKey}storyboard/storyboard.vtt`,
        storyboardSpriteKeys: [`${keys.folderKey}storyboard/sprite_000.jpg`],
        previewKey: `${keys.folderKey}previews/preview.mp4`,
        renditions: ['720p'],
        duration: 42,
        width: 1280,
        height: 720,
      }),
    );

    const video = h.videoRows.get(init.videoId)!;
    expect(video.videoStatus).toBe(VideoStatus.PROCESSED);
    expect(video.thumbnail).toBe(userThumbKey);
    expect(video.processingMetadata?.masterPlaylistKey).toBe(
      `${keys.folderKey}hls/master.m3u8`,
    );

    const completedSse = sseEvents.find((e) => e.type === 'completed');
    expect(completedSse).toBeDefined();
    expect((completedSse?.data as { status: VideoStatus }).status).toBe(
      VideoStatus.PROCESSED,
    );

    // Late failed/DLQ event after PROCESSED must be ignored (SM-3 terminal guard)
    await h.videoProcessFailedConsumer.handleVideoProcessFailed({
      videoId: init.videoId,
      authorId,
      videoKey: sourceKey,
      reason: 'Late failure',
      stage: VideoProcessFailureStage.TRANSCODE,
    });
    expect(h.videoRows.get(init.videoId)?.videoStatus).toBe(
      VideoStatus.PROCESSED,
    );
    expect(await h.drainDeleteStorageEvents()).toBe(0);

    unsubscribe();
  });

  it.each([
    {
      stage: VideoProcessFailureStage.TRANSCODE,
      errorCode: 'INVALID_MEDIA',
      reason: 'Corrupt video stream',
    },
    {
      stage: VideoProcessFailureStage.UPLOAD,
      errorCode: 'STORAGE_PAYLOAD_TOO_LARGE',
      reason: 'HTTP 413 Payload Too Large',
    },
  ])(
    '3. 4xx failure flow (stage=$stage): VideoProcessFailedConsumer -> VideoProcessFailedHandler -> DeleteStorageHandler wipes folder, syncs usedBytes=0, emits SSE failed',
    async ({ stage, errorCode, reason }) => {
      const h = createInMemoryHarness();
      const authorId = randomUUID();

      const init = await h.videoUploadService.initiateUpload(authorId, {
        title: `Fail ${stage}`,
        description: 'desc',
        fileName: 'bad.mp4',
        contentType: 'video/mp4',
        fileSize: 3000,
        thumbnailFileName: 'cover.png',
        thumbnailContentType: 'image/png',
        thumbnailSize: 500,
        videoConfig: {
          visibility: VideoVisibility.PUBLIC,
          allowComments: true,
        },
      });

      const keys = VideoStorageKeys.for(init.videoId);
      const sourceKey = keys.sourceVideoKey('.mp4');
      h.s3Objects.set(sourceKey, 3000);
      h.s3Objects.set(keys.userThumbnailKey('.png'), 500);
      await h.videoUploadService.completeUpload(authorId, {
        videoId: init.videoId,
      });
      h.s3Objects.set(`${keys.folderKey}hls/720p/seg_000.ts`, 1200);

      const { events: sseEvents, unsubscribe } = collectSseEvents(
        h.videoStatusStreamService,
        init.videoId,
        VideoStatus.UPLOADED,
      );

      await h.videoProcessFailedConsumer.handleVideoProcessFailed({
        id: randomUUID(),
        videoId: init.videoId,
        authorId,
        videoKey: sourceKey,
        reason,
        errorCode,
        stage,
      });

      const video = h.videoRows.get(init.videoId)!;
      expect(video.videoStatus).toBe(VideoStatus.FAILED);
      expect(video.failureReason).toBe(reason);

      const drained = await h.drainDeleteStorageEvents();
      expect(drained).toBe(1);

      // Entire folder (artifacts + source + thumbnail) wiped, storages row removed, usedBytes = 0
      expect(
        [...h.s3Objects.keys()].filter((k) => k.startsWith(keys.folderKey)),
      ).toEqual([]);
      expect(h.storageRows.has(keys.folderKey)).toBe(false);
      expect(h.nodeUsedBytes.get('node-1')).toBe(0);

      const failedSse = sseEvents.find((e) => e.type === 'failed');
      expect(failedSse).toBeDefined();
      expect(failedSse?.data).toMatchObject({
        videoId: init.videoId,
        status: VideoStatus.FAILED,
        reason,
        errorCode,
      });

      unsubscribe();
    },
  );

  it('4. max retries (7x) DLQ flow: VideoTranscodeDlqConsumer converges to VideoProcessFailedHandler + DeleteStorageHandler wiping folder, syncing usedBytes=0, emitting SSE failed', async () => {
    const h = createInMemoryHarness();
    const authorId = randomUUID();

    const init = await h.videoUploadService.initiateUpload(authorId, {
      title: 'DLQ Flow Test',
      description: 'desc',
      fileName: 'exhausted.mp4',
      contentType: 'video/mp4',
      fileSize: 4500,
      thumbnailFileName: 'cover.png',
      thumbnailContentType: 'image/png',
      thumbnailSize: 700,
      videoConfig: { visibility: VideoVisibility.PUBLIC, allowComments: true },
    });

    const keys = VideoStorageKeys.for(init.videoId);
    const sourceKey = keys.sourceVideoKey('.mp4');
    h.s3Objects.set(sourceKey, 4500);
    h.s3Objects.set(keys.userThumbnailKey('.png'), 700);
    await h.videoUploadService.completeUpload(authorId, {
      videoId: init.videoId,
    });
    h.s3Objects.set(`${keys.folderKey}hls/720p/seg_000.ts`, 1800);

    const { events: sseEvents, unsubscribe } = collectSseEvents(
      h.videoStatusStreamService,
      init.videoId,
      VideoStatus.UPLOADED,
    );

    const dlqResult = await h.videoTranscodeDlqConsumer.handleTranscodeDlq(
      {
        videoId: init.videoId,
        authorId,
        videoKey: sourceKey,
      },
      {
        properties: {
          messageId: randomUUID(),
          headers: {
            'x-failed-stage': 'TRANSCODE',
            'x-last-error': 'S3 503 exhausted after 7 retries',
            'x-error-code': 'TRANSCODE_MAX_RETRIES',
          },
        },
      },
    );

    expect(dlqResult).toBeUndefined();

    const video = h.videoRows.get(init.videoId)!;
    expect(video.videoStatus).toBe(VideoStatus.FAILED);
    expect(video.failureReason).toBe(
      '[TRANSCODE] S3 503 exhausted after 7 retries',
    );

    const drained = await h.drainDeleteStorageEvents();
    expect(drained).toBe(1);

    expect(
      [...h.s3Objects.keys()].filter((k) => k.startsWith(keys.folderKey)),
    ).toEqual([]);
    expect(h.storageRows.has(keys.folderKey)).toBe(false);
    expect(h.nodeUsedBytes.get('node-1')).toBe(0);

    const failedSse = sseEvents.find((e) => e.type === 'failed');
    expect(failedSse).toBeDefined();
    expect(failedSse?.data).toMatchObject({
      videoId: init.videoId,
      status: VideoStatus.FAILED,
      reason: '[TRANSCODE] S3 503 exhausted after 7 retries',
      errorCode: 'TRANSCODE_MAX_RETRIES',
    });

    unsubscribe();
  });
});

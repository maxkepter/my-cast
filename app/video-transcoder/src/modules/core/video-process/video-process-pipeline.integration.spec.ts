import 'reflect-metadata';
import { AmqpConnection, Nack } from '@golevelup/nestjs-rabbitmq';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  INTERNAL_SERVICE_KEY_HEADER,
  INTERNAL_TOKEN_CONTRACT,
  InternalComModule,
  type InternalTokenContract,
} from '../internal-com';
import {
  JOB_WATCHER_FACTORY,
  type JobWatcherFactory,
  JobWatcherModule,
} from '../job-watcher';
import {
  INBOX_SERVICE,
  InboxService,
  InboxStatus,
  OUTBOX_SERVICE,
  type OutboxServiceContract,
  TOPOLOGY_REGISTRY,
  type TopologyRegistry,
  TransportType,
} from '../messaging';
import {
  INBOX_REPOSITORY,
  type InboxClaimResult,
  type InboxLeaseClaimOptions,
  type InboxLeaseClaimResult,
  type InboxRepository,
} from '../messaging/domain/repositories/inbox.repository.interface';
import { type InboxCreateReq } from '../messaging/dtos/req.dto';
import { type InboxRes } from '../messaging/dtos/res.dto';
import {
  LOCAL_STORAGE_SERVICE,
  type LocalStorageService,
  StorageModule,
} from '../storage';
import {
  type HlsOptions,
  type StoryboardOptions,
  type StoryboardResult,
  type ThumbnailOptions,
  type TranscodeExecutionHooks,
  VIDEO_TRANSCODE_CONTRACT,
  type VideoMetadata,
  type VideoTranscodeContract,
  VideoTranscodeException,
} from '../../infra/video-transcode';
import { VideoProcessCompletedEvent } from './domain/events/video-process-completed.event';
import { VideoProcessFailedEvent } from './domain/events/video-process-failed.event';
import {
  VIDEO_PROCESS_TOPOLOGY,
  VIDEO_TRANSCODE_DLQ,
  VIDEO_TRANSCODE_DLX,
  VIDEO_TRANSCODE_RETRY_10M_QUEUE,
  VIDEO_TRANSCODE_RETRY_2M_QUEUE,
  VIDEO_TRANSCODE_RETRY_30M_QUEUE,
  VIDEO_TRANSCODE_RETRY_5M_QUEUE,
} from './infra/messaging/video-process.topology';
import { VideoUploadConsumer } from './infra/consumers/video-upload.consumer';
import { VideoProcessModule } from './videoprocess.module';

interface InboxRow {
  id: string;
  eventId: string;
  consumer: string;
  eventType: string;
  payload: string;
  transport: TransportType;
  source?: string;
  status: InboxStatus;
  attemptId: string | null;
  lockedUntil: Date | null;
  retryCount: number;
  lastError: string | null;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

class InMemoryInboxRepository implements InboxRepository {
  readonly rows = new Map<string, InboxRow>();

  private key(eventId: string, consumer: string): string {
    return `${eventId}::${consumer}`;
  }

  getRow(eventId: string, consumer: string): InboxRow | undefined {
    return this.rows.get(this.key(eventId, consumer));
  }

  seedRow(
    partial: Partial<InboxRow> & { eventId: string; consumer: string },
  ): InboxRow {
    const now = new Date();
    const row: InboxRow = {
      id: partial.id ?? randomUUID(),
      eventId: partial.eventId,
      consumer: partial.consumer,
      eventType: partial.eventType ?? 'video.uploaded',
      payload: partial.payload ?? '{}',
      transport: partial.transport ?? TransportType.RABBITMQ,
      source: partial.source,
      status: partial.status ?? InboxStatus.PENDING,
      attemptId: partial.attemptId ?? null,
      lockedUntil: partial.lockedUntil ?? null,
      retryCount: partial.retryCount ?? 0,
      lastError: partial.lastError ?? null,
      processedAt: partial.processedAt ?? null,
      createdAt: partial.createdAt ?? now,
      updatedAt: partial.updatedAt ?? now,
    };
    this.rows.set(this.key(partial.eventId, partial.consumer), row);
    return row;
  }

  clear(): void {
    this.rows.clear();
  }

  async claimWithLease(
    req: InboxCreateReq,
    options: Required<InboxLeaseClaimOptions>,
  ): Promise<InboxLeaseClaimResult> {
    const k = this.key(req.eventId, req.consumer);
    const now = new Date();
    const ttl = Math.max(1, Math.floor(options.leaseTtlSeconds));
    const max = options.maxRetries;
    const attemptId = randomUUID();
    const existing = this.rows.get(k);

    if (!existing) {
      const lockedUntil = new Date(now.getTime() + ttl * 1000);
      const row = this.seedRow({
        ...req,
        status: InboxStatus.PENDING,
        attemptId,
        lockedUntil,
        retryCount: 0,
      });
      return {
        status: 'CLAIMED_NEW',
        inboxId: row.id,
        attemptId,
        retryCount: 0,
        lockedUntil,
      };
    }

    if (existing.status === InboxStatus.PROCESSED) {
      return { status: 'PROCESSED', retryCount: existing.retryCount };
    }

    const leaseExpired =
      existing.lockedUntil === null ||
      existing.lockedUntil.getTime() <= now.getTime();
    const canReclaim =
      existing.retryCount < max &&
      (existing.status === InboxStatus.FAILED ||
        (existing.status === InboxStatus.PENDING && leaseExpired));

    if (canReclaim) {
      existing.status = InboxStatus.PENDING;
      existing.attemptId = attemptId;
      existing.lockedUntil = new Date(now.getTime() + ttl * 1000);
      existing.retryCount += 1;
      existing.updatedAt = now;
      return {
        status: 'CLAIMED_RETRY',
        inboxId: existing.id,
        attemptId,
        retryCount: existing.retryCount,
        lockedUntil: existing.lockedUntil,
      };
    }

    if (
      existing.retryCount >= max &&
      (existing.status === InboxStatus.FAILED ||
        (existing.status === InboxStatus.PENDING && leaseExpired))
    ) {
      existing.status = InboxStatus.FAILED;
      existing.lastError = 'maximum retries exceeded';
      existing.lockedUntil = null;
      existing.attemptId = null;
      existing.updatedAt = now;
      return { status: 'EXHAUSTED', retryCount: existing.retryCount };
    }

    return {
      status: 'BUSY_ACTIVE_LEASE',
      retryCount: existing.retryCount,
      lockedUntil: existing.lockedUntil,
    };
  }

  async renewLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const row = this.getRow(eventId, consumer);
    const now = Date.now();
    if (
      !row ||
      row.attemptId !== attemptId ||
      row.status !== InboxStatus.PENDING ||
      !row.lockedUntil ||
      row.lockedUntil.getTime() <= now
    ) {
      return false;
    }
    row.lockedUntil = new Date(
      now + Math.max(1, Math.floor(ttlSeconds)) * 1000,
    );
    row.updatedAt = new Date(now);
    return true;
  }

  async verifyAttempt(
    eventId: string,
    consumer: string,
    attemptId: string,
  ): Promise<boolean> {
    const row = this.getRow(eventId, consumer);
    const now = Date.now();
    return Boolean(
      row &&
      row.attemptId === attemptId &&
      row.status === InboxStatus.PENDING &&
      row.lockedUntil &&
      row.lockedUntil.getTime() > now,
    );
  }

  async markFailedReleaseLease(
    eventId: string,
    consumer: string,
    attemptId: string,
    error: string,
  ): Promise<boolean> {
    const row = this.getRow(eventId, consumer);
    if (
      !row ||
      row.attemptId !== attemptId ||
      row.status !== InboxStatus.PENDING
    ) {
      return false;
    }
    row.status = InboxStatus.FAILED;
    row.lastError = error;
    row.lockedUntil = null;
    row.attemptId = null;
    row.updatedAt = new Date();
    return true;
  }

  async markExhausted(
    eventId: string,
    consumer: string,
    error: string,
    attemptId?: string,
    maxRetries = 7,
  ): Promise<boolean> {
    const row = this.getRow(eventId, consumer);
    if (!row || row.status === InboxStatus.PROCESSED) {
      return false;
    }
    const now = Date.now();
    if (attemptId) {
      if (row.attemptId !== attemptId || row.status !== InboxStatus.PENDING) {
        return false;
      }
    } else {
      const leaseExpired =
        row.lockedUntil === null || row.lockedUntil.getTime() <= now;
      if (
        row.retryCount < maxRetries ||
        (row.status !== InboxStatus.FAILED &&
          !(row.status === InboxStatus.PENDING && leaseExpired))
      ) {
        return false;
      }
    }
    row.status = InboxStatus.FAILED;
    row.lastError = error;
    row.lockedUntil = null;
    row.attemptId = null;
    row.updatedAt = new Date(now);
    return true;
  }

  async tryInsert(): Promise<boolean> {
    return true;
  }
  async findByEventAndConsumer(
    eventId: string,
    consumer: string,
  ): Promise<InboxRes | null> {
    const row = this.getRow(eventId, consumer);
    return row ? (row as unknown as InboxRes) : null;
  }
  async claimForExecution(): Promise<InboxClaimResult> {
    throw new Error('claimForExecution not used in lease pipeline');
  }
  async markAsProcessed(): Promise<boolean> {
    return false;
  }
  async markAsFailed(): Promise<boolean> {
    return false;
  }
  async deleteProcessedBefore(): Promise<number> {
    return 0;
  }
}

function createInMemoryDataSource(repo: InMemoryInboxRepository): DataSource {
  return {
    transaction: async <T>(
      runInTransaction: (manager: unknown) => Promise<T>,
    ): Promise<T> => {
      const manager = {
        createQueryBuilder: () => {
          let updates: Record<string, unknown> = {};
          let params: Record<string, unknown> = {};
          const builder = {
            update: () => builder,
            set: (s: Record<string, unknown>) => {
              updates = s;
              return builder;
            },
            where: (_sql: string, p: Record<string, unknown>) => {
              params = p;
              return builder;
            },
            execute: async () => {
              const row = repo.getRow(
                String(params.eventId),
                String(params.consumer),
              );
              const now = Date.now();
              if (
                !row ||
                row.attemptId !== String(params.attemptId) ||
                row.status !== InboxStatus.PENDING ||
                !row.lockedUntil ||
                row.lockedUntil.getTime() <= now
              ) {
                return { affected: 0 };
              }
              if (updates.status === 'FAILED') {
                row.status = InboxStatus.FAILED;
                row.lastError = String(updates.lastError ?? '');
                row.lockedUntil = null;
              } else {
                row.status = InboxStatus.PROCESSED;
                row.processedAt = new Date(now);
                row.lockedUntil = null;
              }
              row.updatedAt = new Date(now);
              return { affected: 1 };
            },
          };
          return builder;
        },
      };
      return runInTransaction(manager);
    },
  } as unknown as DataSource;
}

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function listenServer(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      resolve(addr.port);
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason instanceof Error ? signal.reason : new Error('Aborted');
  }
}

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

@Global()
@Module({})
class InMemoryMessagingHostModule {
  static forTest(deps: {
    topologyRegistry: TopologyRegistry;
    inboxRepo: InMemoryInboxRepository;
    outbox: OutboxServiceContract;
    amqp: unknown;
  }) {
    return {
      module: InMemoryMessagingHostModule,
      providers: [
        { provide: TOPOLOGY_REGISTRY, useValue: deps.topologyRegistry },
        { provide: INBOX_REPOSITORY, useValue: deps.inboxRepo },
        { provide: OUTBOX_SERVICE, useValue: deps.outbox },
        {
          provide: DataSource,
          useValue: createInMemoryDataSource(deps.inboxRepo),
        },
        InboxService,
        { provide: INBOX_SERVICE, useExisting: InboxService },
        { provide: AmqpConnection, useValue: deps.amqp },
      ],
      exports: [
        TOPOLOGY_REGISTRY,
        INBOX_SERVICE,
        OUTBOX_SERVICE,
        AmqpConnection,
      ],
    };
  }
}

describe('VideoProcess Pipeline Integration (Real NestJS DI + HTTP Storage + S3)', () => {
  const INTERNAL_SECRET = 'video-process-pipeline-integration-secret';
  const CONSUMER_NAME = 'video-transcoder.VideoUploadConsumer';
  const NODE_ID = 'node-1';

  let backendServer: Server;
  let s3Server: Server;
  let backendOrigin: string;
  let s3Origin: string;

  let moduleRef: TestingModule;
  let consumer: VideoUploadConsumer;
  let localStorageService: LocalStorageService;
  let tokenService: InternalTokenContract;
  let jobWatcherFactory: JobWatcherFactory;

  const inboxRepo = new InMemoryInboxRepository();
  const outboxPublished: unknown[] = [];
  const amqpPublishes: Array<{
    exchange: string;
    routingKey: string;
    payload: unknown;
    options: { persistent?: boolean; headers?: Record<string, unknown> };
  }> = [];
  const registeredTopologies: unknown[] = [];
  const s3Store = new Map<string, Buffer>();
  const deleteSubprefixCalls: Array<{
    folderKey: string;
    nodeId: string;
    subPrefixes: string[];
  }> = [];
  const presignCalls: string[][] = [];
  const confirmCalls: string[][] = [];
  const createdTempDirs: string[] = [];

  let nextPresignStatus: number | null = null;
  let nextS3PutHook:
    ((key: string, signal?: AbortSignal) => Promise<void> | void) | null = null;
  let transcodeOverride:
    | ((inputPath: string, hlsDir: string, opt: HlsOptions) => Promise<string>)
    | null = null;
  let probeOverride:
    | ((
        filePath: string,
        options?: TranscodeExecutionHooks,
      ) => Promise<VideoMetadata>)
    | null = null;

  const amqpChannel = new EventEmitter();
  const amqpManagedConnection = new EventEmitter();

  const amqpMock = {
    channel: amqpChannel,
    managedConnection: amqpManagedConnection,
    publish: vi.fn(
      async (
        exchange: string,
        routingKey: string,
        payload: unknown,
        options: {
          persistent?: boolean;
          headers?: Record<string, unknown>;
        } = {},
      ) => {
        amqpPublishes.push({ exchange, routingKey, payload, options });
      },
    ),
  };

  const outboxMock: OutboxServiceContract = {
    publish: vi.fn(async (event: unknown) => {
      outboxPublished.push(event);
      return {} as never;
    }),
    publishMany: vi.fn(async (events: unknown[]) => {
      outboxPublished.push(...events);
      return [];
    }),
    processPending: vi.fn(async () => 0),
    cleanupOldMessages: vi.fn(async () => 0),
  };

  const topologyRegistryMock: TopologyRegistry = {
    register: vi.fn((topology: unknown) => {
      registeredTopologies.push(topology);
    }),
    getAll: vi.fn(() => registeredTopologies as never),
  };

  const transcodeStub: VideoTranscodeContract = {
    probe: async (filePath, options) => {
      throwIfAborted(options?.signal);
      if (probeOverride) {
        return probeOverride(filePath, options);
      }
      options?.onProgressHeartbeat?.({ stage: 'probe', percent: 100 });
      return {
        duration: 12,
        width: 1280,
        height: 720,
        aspectRatio: '16:9',
        fps: 30,
        bitrate: 2_500_000,
        videoCodec: 'h264',
        audioCodec: 'aac',
        size: 1024,
      };
    },
    validate: async () => true,
    transcodeHls: async (inputPath, outputDir, opt) => {
      throwIfAborted(opt.signal);
      if (transcodeOverride) {
        return transcodeOverride(inputPath, outputDir, opt);
      }
      await mkdir(outputDir, { recursive: true });
      for (const rendition of opt.renditions) {
        throwIfAborted(opt.signal);
        const resDir = join(outputDir, rendition.resolution);
        await mkdir(resDir, { recursive: true });
        await writeFile(
          join(resDir, 'seg_000.ts'),
          Buffer.from(`ts-${rendition.resolution}`),
        );
        await writeFile(
          join(resDir, 'playlist.m3u8'),
          Buffer.from('#EXTM3U\n#EXTINF:6.0,\nseg_000.ts\n#EXT-X-ENDLIST\n'),
        );
        opt.onProgressHeartbeat?.({
          stage: `hls-${rendition.resolution}`,
          percent: 50,
        });
      }
      const masterPath = join(outputDir, 'master.m3u8');
      await writeFile(
        masterPath,
        Buffer.from(
          '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n360p/playlist.m3u8\n',
        ),
      );
      return masterPath;
    },
    generateThumbnail: async (
      _inputPath,
      outputPath,
      options?: ThumbnailOptions,
    ) => {
      throwIfAborted(options?.signal);
      await writeFile(outputPath, Buffer.from('fake-jpeg-thumb'));
      return outputPath;
    },
    generateStoryboard: async (
      _inputPath,
      outputDir,
      opt: StoryboardOptions,
    ): Promise<StoryboardResult> => {
      throwIfAborted(opt.signal);
      await mkdir(outputDir, { recursive: true });
      const vttPath = join(outputDir, 'storyboard.vtt');
      const spritePath = join(outputDir, 'sprite_000.jpg');
      await writeFile(
        vttPath,
        Buffer.from(
          'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nsprite_000.jpg#xywh=0,0,160,90\n',
        ),
      );
      await writeFile(spritePath, Buffer.from('fake-sprite-jpg'));
      return { vttPath, spritePaths: [spritePath] };
    },
    generatePreview: async (_inputPath, outputPath, opt) => {
      throwIfAborted(opt?.signal);
      await writeFile(outputPath, Buffer.from('fake-preview-mp4'));
      return outputPath;
    },
    extractAudio: async (_inputPath, outputPath) => outputPath,
    compress: async (_inputPath, outputPath) => ({
      outputPath,
      originalSizeBytes: 100,
      compressedSizeBytes: 50,
      compressionRatio: 2,
    }),
  };

  beforeAll(async () => {
    s3Server = createServer(
      async (req: IncomingMessage, res: ServerResponse) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (req.method === 'PUT' && url.pathname.startsWith('/s3/')) {
          const key = decodeURIComponent(url.pathname.slice('/s3/'.length));
          if (nextS3PutHook) {
            const ac = new AbortController();
            req.on('close', () => ac.abort());
            try {
              await nextS3PutHook(key, ac.signal);
            } catch {
              if (!res.headersSent) {
                res.statusCode = 499;
                res.end();
              }
              return;
            }
          }
          const body = await readRawBody(req);
          s3Store.set(key, body);
          res.statusCode = 200;
          res.setHeader('etag', `"etag-${s3Store.size}"`);
          res.end();
          return;
        }

        if (req.method === 'GET' && url.pathname.startsWith('/s3/')) {
          const key = decodeURIComponent(url.pathname.slice('/s3/'.length));
          const data = s3Store.get(key);
          if (!data) {
            res.statusCode = 404;
            res.end('Not Found');
            return;
          }
          res.statusCode = 200;
          res.setHeader('content-length', String(data.length));
          res.end(data);
          return;
        }

        res.statusCode = 404;
        res.end('Unhandled S3 route');
      },
    );

    s3Origin = `http://127.0.0.1:${await listenServer(s3Server)}`;

    backendServer = createServer(
      async (req: IncomingMessage, res: ServerResponse) => {
        const suppliedKey = req.headers[INTERNAL_SERVICE_KEY_HEADER];
        if (!tokenService || !tokenService.verifyKey(suppliedKey)) {
          res.statusCode = 401;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ message: 'Unauthorized internal request' }));
          return;
        }

        const url = new URL(req.url ?? '/', 'http://127.0.0.1');

        const dlMatch = /^\/api\/v1\/storage\/(.+)\/presigned-download$/.exec(
          url.pathname,
        );
        if (req.method === 'GET' && dlMatch) {
          const key = decodeURIComponent(dlMatch[1]);
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              url: `${s3Origin}/s3/${encodeURIComponent(key)}?sig=mock-dl`,
              expiresAt: new Date(Date.now() + 600_000).toISOString(),
            }),
          );
          return;
        }

        if (
          req.method === 'POST' &&
          url.pathname === '/api/v1/storage/delete-subprefixes'
        ) {
          const body = await readJsonBody<{
            folderKey: string;
            nodeId: string;
            subPrefixes: string[];
          }>(req);
          deleteSubprefixCalls.push(body);
          let deletedCount = 0;
          for (const key of [...s3Store.keys()]) {
            if (
              body.subPrefixes.some((sub) =>
                key.startsWith(`${body.folderKey}${sub}`),
              )
            ) {
              s3Store.delete(key);
              deletedCount++;
            }
          }
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ deletedCount }));
          return;
        }

        if (
          req.method === 'POST' &&
          url.pathname === '/api/v1/storage/batch-presign-upload'
        ) {
          if (nextPresignStatus !== null) {
            const status = nextPresignStatus;
            res.statusCode = status;
            res.setHeader('content-type', 'application/json');
            res.end(
              JSON.stringify({
                message:
                  status === 413
                    ? 'Payload Too Large'
                    : 'Storage service unavailable',
              }),
            );
            return;
          }

          const body = await readJsonBody<{
            folderKey: string;
            nodeId: string;
            items: Array<{ key: string; size: number }>;
          }>(req);
          presignCalls.push(body.items.map((i) => i.key));
          const expiresAt = new Date(Date.now() + 600_000).toISOString();
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              folderKey: body.folderKey,
              nodeId: body.nodeId,
              expiresAt,
              urls: body.items.map((item) => ({
                key: item.key,
                url: `${s3Origin}/s3/${encodeURIComponent(item.key)}?sig=mock-put`,
                expiresAt,
              })),
            }),
          );
          return;
        }

        if (
          req.method === 'POST' &&
          url.pathname === '/api/v1/storage/batch-confirm'
        ) {
          const body = await readJsonBody<{
            folderKey: string;
            nodeId: string;
            keys: string[];
          }>(req);
          confirmCalls.push(body.keys);
          const missingKeys = body.keys.filter((k) => !s3Store.has(k));
          let totalFolderBytes = 0;
          for (const k of body.keys) {
            totalFolderBytes += s3Store.get(k)?.length ?? 0;
          }
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              folderKey: body.folderKey,
              nodeId: body.nodeId,
              confirmed: missingKeys.length === 0,
              confirmedCount: body.keys.length - missingKeys.length,
              totalFolderBytes,
              missingKeys,
            }),
          );
          return;
        }

        res.statusCode = 404;
        res.end('Unhandled Backend route');
      },
    );

    backendOrigin = `http://127.0.0.1:${await listenServer(backendServer)}`;

    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              BACKEND_URL: backendOrigin,
              INTERNAL_SERVICE_KEY: INTERNAL_SECRET,
              UPLOAD_CONCURRENCY: 4,
              UPLOAD_MAX_PUT_ATTEMPTS: 2,
              UPLOAD_RETRY_BASE_DELAY_MS: 5,
              UPLOAD_CONFIRM_MAX_RETRIES: 1,
              INTERNAL_COM_RETRY_MAX_ATTEMPTS: 1,
            }),
          ],
        }),
        InMemoryMessagingHostModule.forTest({
          topologyRegistry: topologyRegistryMock,
          inboxRepo,
          outbox: outboxMock,
          amqp: amqpMock,
        }),
        JobWatcherModule,
        InternalComModule,
        StorageModule,
        VideoProcessModule,
      ],
    })
      .overrideProvider(VIDEO_TRANSCODE_CONTRACT)
      .useValue(transcodeStub)
      .compile();

    consumer = moduleRef.get(VideoUploadConsumer);
    localStorageService = moduleRef.get<LocalStorageService>(
      LOCAL_STORAGE_SERVICE,
    );
    tokenService = moduleRef.get<InternalTokenContract>(
      INTERNAL_TOKEN_CONTRACT,
    );
    jobWatcherFactory = moduleRef.get<JobWatcherFactory>(JOB_WATCHER_FACTORY);

    const origCreateTempDir =
      localStorageService.createTempDir.bind(localStorageService);
    vi.spyOn(localStorageService, 'createTempDir').mockImplementation(
      async (prefix?: string) => {
        const dir = await origCreateTempDir(prefix);
        createdTempDirs.push(dir);
        return dir;
      },
    );
  });

  afterAll(async () => {
    for (const dir of createdTempDirs) {
      await localStorageService.deleteDir(dir).catch(() => undefined);
    }
    await moduleRef?.close();
    if (backendServer) await closeServer(backendServer);
    if (s3Server) await closeServer(s3Server);
  });

  beforeEach(() => {
    inboxRepo.clear();
    outboxPublished.length = 0;
    amqpPublishes.length = 0;
    s3Store.clear();
    deleteSubprefixCalls.length = 0;
    presignCalls.length = 0;
    confirmCalls.length = 0;
    createdTempDirs.length = 0;
    nextPresignStatus = null;
    nextS3PutHook = null;
    transcodeOverride = null;
    probeOverride = null;
    amqpMock.publish.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    const origCreateTempDir =
      localStorageService.createTempDir.bind(localStorageService);
    vi.spyOn(localStorageService, 'createTempDir').mockImplementation(
      async (prefix?: string) => {
        const dir = await origCreateTempDir(prefix);
        createdTempDirs.push(dir);
        return dir;
      },
    );
  });

  function buildPayload(overrides: Partial<Record<string, unknown>> = {}) {
    const videoId = (overrides.videoId as string) ?? randomUUID();
    return {
      id: (overrides.id as string) ?? randomUUID(),
      videoId,
      authorId: 'author-1',
      videoKey: `videos/${videoId}/source.mp4`,
      hasThumbnail: false,
      thumbnailKey: `videos/${videoId}/thumbnail.png`,
      nodeId: NODE_ID,
      occuredOn: new Date().toISOString(),
      ...overrides,
    };
  }

  describe('1. 2-Worker Zombie Fencing (3 checkpoints)', () => {
    it('blocks stale Worker A at verifyAttempt before presign/confirm while Worker B wipes subprefixes and completes', async () => {
      const eventId = randomUUID();
      const videoId = randomUUID();
      const payload = buildPayload({
        id: eventId,
        videoId,
        hasThumbnail: true,
        thumbnailKey: `videos/${videoId}/thumbnail.png`,
      });

      // Seed original files + stale artifacts from a previous crashed run
      s3Store.set(
        `videos/${videoId}/source.mp4`,
        Buffer.from('raw-source-video'),
      );
      s3Store.set(
        `videos/${videoId}/thumbnail.png`,
        Buffer.from('original-thumb'),
      );
      s3Store.set(
        `videos/${videoId}/hls/360p/stale.ts`,
        Buffer.from('stale-ts'),
      );
      s3Store.set(
        `videos/${videoId}/storyboard/stale.vtt`,
        Buffer.from('stale-vtt'),
      );
      s3Store.set(
        `videos/${videoId}/previews/stale.mp4`,
        Buffer.from('stale-preview'),
      );
      s3Store.set(
        `videos/${videoId}/thumbnails/stale.jpg`,
        Buffer.from('stale-thumb'),
      );

      const workerAPaused = createDeferred();
      const workerACanResume = createDeferred();
      let transcodeCallCount = 0;

      transcodeOverride = async (inputPath, outputDir, opt) => {
        transcodeCallCount++;
        if (transcodeCallCount === 1) {
          // Worker A stalls inside transcode
          workerAPaused.resolve();
          await workerACanResume.promise;
        }
        await mkdir(outputDir, { recursive: true });
        for (const r of opt.renditions) {
          const d = join(outputDir, r.resolution);
          await mkdir(d, { recursive: true });
          await writeFile(
            join(d, 'seg_000.ts'),
            Buffer.from(`ts-${r.resolution}`),
          );
          await writeFile(
            join(d, 'playlist.m3u8'),
            Buffer.from('#EXTM3U\n#EXTINF:6.0,\nseg_000.ts\n#EXT-X-ENDLIST\n'),
          );
        }
        const master = join(outputDir, 'master.m3u8');
        await writeFile(master, Buffer.from('#EXTM3U\n'));
        return master;
      };

      // Start Worker A
      const workerAPromise = consumer.handleVideoUpload(payload);
      await workerAPaused.promise;

      const rowAfterA = inboxRepo.getRow(eventId, CONSUMER_NAME)!;
      const attemptA = rowAfterA.attemptId!;
      expect(attemptA).toBeTruthy();
      expect(rowAfterA.retryCount).toBe(0);

      // Simulate Worker A lease expiring past lockedUntil
      rowAfterA.lockedUntil = new Date(Date.now() - 1000);

      // Checkpoint 1: Worker A renewLease fails with false (LEASE_LOST) once lease expired/stolen
      const inboxService = moduleRef.get<InboxService>(INBOX_SERVICE);
      expect(
        await inboxService.renewLease(eventId, CONSUMER_NAME, attemptA, 120),
      ).toBe(false);

      // Worker B reclaims (CLAIMED_RETRY, attemptId = B, retryCount = 1), wipes subprefixes, completes
      const workerBResult = await consumer.handleVideoUpload(payload);
      expect(workerBResult).toBeUndefined();

      const rowAfterB = inboxRepo.getRow(eventId, CONSUMER_NAME)!;
      expect(rowAfterB.status).toBe(InboxStatus.PROCESSED);
      expect(rowAfterB.retryCount).toBe(1);
      expect(rowAfterB.attemptId).not.toBe(attemptA);

      // Verify delete-subprefixes wiped stale artifacts but preserved source.mp4 & thumbnail.png
      expect(deleteSubprefixCalls).toHaveLength(1);
      expect(deleteSubprefixCalls[0].folderKey).toBe(`videos/${videoId}/`);
      expect(s3Store.has(`videos/${videoId}/source.mp4`)).toBe(true);
      expect(s3Store.has(`videos/${videoId}/thumbnail.png`)).toBe(true);
      expect(s3Store.has(`videos/${videoId}/hls/360p/stale.ts`)).toBe(false);
      expect(s3Store.has(`videos/${videoId}/storyboard/stale.vtt`)).toBe(false);
      expect(s3Store.has(`videos/${videoId}/previews/stale.mp4`)).toBe(false);
      expect(s3Store.has(`videos/${videoId}/thumbnails/stale.jpg`)).toBe(false);

      const presignCountBeforeAResumes = presignCalls.length;
      const confirmCountBeforeAResumes = confirmCalls.length;

      // Wake Worker A: Checkpoint 2 (verifyAttempt before batchPresignUpload) blocks Worker A
      workerACanResume.resolve();
      const workerAResult = await workerAPromise;
      expect(workerAResult).toBeUndefined(); // Silent ACK

      // Worker A made 0 presign or confirm calls after waking up
      expect(presignCalls.length).toBe(presignCountBeforeAResumes);
      expect(confirmCalls.length).toBe(confirmCountBeforeAResumes);

      // Checkpoint 3: completeWithOutbox rejects stale attemptId A and rolls back Outbox (0 duplicate events)
      const zombieCommit = await inboxService.completeWithOutbox({
        eventId,
        consumer: CONSUMER_NAME,
        attemptId: attemptA,
        events: [
          new VideoProcessCompletedEvent({
            videoId,
            authorId: 'author-1',
            videoKey: payload.videoKey as string,
            masterPlaylistKey: `videos/${videoId}/hls/master.m3u8`,
            thumbnailKey: `videos/${videoId}/thumbnail.png`,
            storyboardVttKey: `videos/${videoId}/storyboard/storyboard.vtt`,
            storyboardSpriteKeys: [
              `videos/${videoId}/storyboard/sprite_000.jpg`,
            ],
            previewKey: `videos/${videoId}/previews/preview.mp4`,
            renditions: ['360p'],
            duration: 12,
            width: 1280,
            height: 720,
          }),
        ],
      });
      expect(zombieCommit).toBe(false);

      // Exactly 1 completed event in Outbox (from Worker B only)
      expect(outboxPublished).toHaveLength(1);
      expect(outboxPublished[0]).toBeInstanceOf(VideoProcessCompletedEvent);

      // Every tempDir (including Worker A's) was deleted
      expect(createdTempDirs.length).toBeGreaterThanOrEqual(2);
      for (const dir of createdTempDirs) {
        expect(existsSync(dir)).toBe(false);
      }
    });
  });

  describe('2. 5-Branch Lease & Schema Gate', () => {
    it('routes non-UUID videoId to Nack(false) without touching inbox', async () => {
      const result = await consumer.handleVideoUpload({
        id: randomUUID(),
        videoId: 'not-a-uuid',
        authorId: 'author-1',
        videoKey: 'videos/not-a-uuid/source.mp4',
      });
      expect(result).toBeInstanceOf(Nack);
      expect((result as Nack).requeue).toBe(false);
      expect(inboxRepo.rows.size).toBe(0);
    });

    it('handles CLAIMED_NEW -> PROCESSED (skip + ACK)', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('source-video'));

      // CLAIMED_NEW
      const res1 = await consumer.handleVideoUpload(payload);
      expect(res1).toBeUndefined();
      expect(outboxPublished).toHaveLength(1);
      expect(deleteSubprefixCalls).toHaveLength(0);

      // PROCESSED -> skip + ACK
      const res2 = await consumer.handleVideoUpload(payload);
      expect(res2).toBeUndefined();
      expect(outboxPublished).toHaveLength(1);
      expect(presignCalls).toHaveLength(1); // unchanged from first run
    });

    it('defers BUSY_ACTIVE_LEASE to retry.2m without incrementing retryCount', async () => {
      const payload = buildPayload();
      inboxRepo.seedRow({
        eventId: payload.id as string,
        consumer: CONSUMER_NAME,
        status: InboxStatus.PENDING,
        attemptId: randomUUID(),
        lockedUntil: new Date(Date.now() + 60_000),
        retryCount: 2,
      });

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      expect(
        inboxRepo.getRow(payload.id as string, CONSUMER_NAME)?.retryCount,
      ).toBe(2);
      expect(amqpPublishes).toHaveLength(1);
      expect(amqpPublishes[0].routingKey).toBe(VIDEO_TRANSCODE_RETRY_2M_QUEUE);
      expect(amqpPublishes[0].options.headers?.['x-retry-count']).toBe(2);
    });

    it('handles EXHAUSTED by marking exhausted and publishing to video.transcode.dlq', async () => {
      const payload = buildPayload();
      inboxRepo.seedRow({
        eventId: payload.id as string,
        consumer: CONSUMER_NAME,
        status: InboxStatus.FAILED,
        attemptId: null,
        lockedUntil: null,
        retryCount: 7,
      });

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      expect(amqpPublishes).toHaveLength(1);
      expect(amqpPublishes[0].exchange).toBe(VIDEO_TRANSCODE_DLX);
      expect(amqpPublishes[0].routingKey).toBe(VIDEO_TRANSCODE_DLQ);
      expect(amqpPublishes[0].options.headers).toMatchObject({
        'x-failed-stage': 'DLQ',
        'x-last-error': 'Max inbox retries exceeded',
        'x-error-code': 'MAX_RETRIES_EXCEEDED',
      });
    });
  });

  describe('3. JobWatcherSession & AbortSignal', () => {
    it('aborts active transcode on STALL_TIMEOUT and cleans up tempDir', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('source-video'));

      const origCreateSession =
        jobWatcherFactory.createSession.bind(jobWatcherFactory);
      vi.spyOn(jobWatcherFactory, 'createSession').mockImplementation(
        (opts) => {
          const session = origCreateSession({
            ...opts,
            surveyStallTimeoutMs: 60,
            stallTimeoutMs: 60,
          });
          const origEnter = session.enterExecutionStage.bind(session);
          session.enterExecutionStage = () =>
            origEnter({ executionBudgetMs: 5000, stallTimeoutMs: 60 });
          return session;
        },
      );

      let observedAbort = false;
      transcodeOverride = (_inputPath, _outputDir, opt) =>
        new Promise((_resolve, reject) => {
          opt.signal?.addEventListener('abort', () => {
            observedAbort = true;
            reject(new Error('Transcode aborted by stall watchdog'));
          });
        });

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      expect(observedAbort).toBe(true);
      expect(amqpPublishes).toHaveLength(1);
      expect(amqpPublishes[0].routingKey).toBe(VIDEO_TRANSCODE_RETRY_2M_QUEUE);
      for (const dir of createdTempDirs) {
        expect(existsSync(dir)).toBe(false);
      }
    });

    it('aborts active native-fetch PUT on AMQP_DISCONNECTED, releases lease, and cleans up tempDir', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('source-video'));

      nextS3PutHook = async (_key, signal) => {
        amqpChannel.emit('close');
        await new Promise((resolve) => setTimeout(resolve, 20));
        if (signal?.aborted) {
          throw new Error('PUT aborted on AMQP disconnect');
        }
      };

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      const row = inboxRepo.getRow(payload.id as string, CONSUMER_NAME)!;
      expect(row.status).toBe(InboxStatus.FAILED);
      expect(row.attemptId).toBeNull();
      expect(amqpPublishes).toHaveLength(0);
      for (const dir of createdTempDirs) {
        expect(existsSync(dir)).toBe(false);
      }
    });

    it('aborts on EXECUTION_BUDGET_EXCEEDED (T_max), marks exhausted, routes to video.transcode.dlq, and cleans up tempDir', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('source-video'));

      const origCreateSession =
        jobWatcherFactory.createSession.bind(jobWatcherFactory);
      vi.spyOn(jobWatcherFactory, 'createSession').mockImplementation(
        (opts) => {
          const session = origCreateSession(opts);
          const origEnter = session.enterExecutionStage.bind(session);
          session.enterExecutionStage = () =>
            origEnter({ executionBudgetMs: 60, stallTimeoutMs: 5000 });
          return session;
        },
      );

      transcodeOverride = (_inputPath, _outputDir, opt) =>
        new Promise((_resolve, reject) => {
          opt.signal?.addEventListener('abort', () => {
            reject(new Error('Execution budget exceeded'));
          });
        });

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      expect(amqpPublishes).toHaveLength(1);
      expect(amqpPublishes[0].exchange).toBe(VIDEO_TRANSCODE_DLX);
      expect(amqpPublishes[0].routingKey).toBe(VIDEO_TRANSCODE_DLQ);
      expect(amqpPublishes[0].options.headers?.['x-error-code']).toBe(
        'MAX_DURATION_EXCEEDED',
      );
      for (const dir of createdTempDirs) {
        expect(existsSync(dir)).toBe(false);
      }
    });
  });

  describe('4. Tier-2 Error Routing Lifecycle', () => {
    it('routes permanent INVALID_MEDIA (stage: TRANSCODE) to failTerminalWithOutbox without retry', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('corrupt-video'));

      probeOverride = async () => {
        throw new VideoTranscodeException(
          'Invalid video stream',
          'INVALID_MEDIA',
        );
      };

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      expect(amqpPublishes).toHaveLength(0);
      expect(outboxPublished).toHaveLength(1);
      const evt = outboxPublished[0] as VideoProcessFailedEvent;
      expect(evt).toBeInstanceOf(VideoProcessFailedEvent);
      expect(evt.stage).toBe('TRANSCODE');
      expect(evt.errorCode).toBe('INVALID_MEDIA');
    });

    it('routes permanent HTTP 413 on storage (stage: UPLOAD) to failTerminalWithOutbox without retry', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('source-video'));
      nextPresignStatus = 413;

      const res = await consumer.handleVideoUpload(payload);
      expect(res).toBeUndefined();
      expect(amqpPublishes).toHaveLength(0);
      expect(outboxPublished).toHaveLength(1);
      const evt = outboxPublished[0] as VideoProcessFailedEvent;
      expect(evt).toBeInstanceOf(VideoProcessFailedEvent);
      expect(evt.stage).toBe('UPLOAD');
    });

    it('climbs transient 503 retry ladder 2m(0,1) -> 5m(2,3) -> 10m(4,5) -> 30m(6) -> dlq(7)', async () => {
      const payload = buildPayload();
      s3Store.set(payload.videoKey as string, Buffer.from('source-video'));
      nextPresignStatus = 503;

      const expectedQueues = [
        VIDEO_TRANSCODE_RETRY_2M_QUEUE, // retryCount = 0
        VIDEO_TRANSCODE_RETRY_2M_QUEUE, // retryCount = 1
        VIDEO_TRANSCODE_RETRY_5M_QUEUE, // retryCount = 2
        VIDEO_TRANSCODE_RETRY_5M_QUEUE, // retryCount = 3
        VIDEO_TRANSCODE_RETRY_10M_QUEUE, // retryCount = 4
        VIDEO_TRANSCODE_RETRY_10M_QUEUE, // retryCount = 5
        VIDEO_TRANSCODE_RETRY_30M_QUEUE, // retryCount = 6
      ];

      for (let attempt = 0; attempt < expectedQueues.length; attempt++) {
        const res = await consumer.handleVideoUpload(payload);
        expect(res).toBeUndefined();
        const published = amqpPublishes[attempt];
        expect(published.routingKey).toBe(expectedQueues[attempt]);
        expect(published.options.headers?.['x-retry-count']).toBe(attempt);
        expect(published.options.headers?.['x-failed-stage']).toBe('UPLOAD');
      }

      // 8th delivery (retryCount = 7) -> markExhausted + DLQ with required headers
      const finalRes = await consumer.handleVideoUpload(payload);
      expect(finalRes).toBeUndefined();
      expect(amqpPublishes).toHaveLength(8);
      const dlqPublish = amqpPublishes[7];
      expect(dlqPublish.exchange).toBe(VIDEO_TRANSCODE_DLX);
      expect(dlqPublish.routingKey).toBe(VIDEO_TRANSCODE_DLQ);
      expect(dlqPublish.options.headers).toMatchObject({
        'x-failed-stage': 'UPLOAD',
        'x-last-error': expect.any(String),
        'x-error-code': expect.any(String),
      });
      expect(outboxPublished).toHaveLength(0);
    });
  });
});

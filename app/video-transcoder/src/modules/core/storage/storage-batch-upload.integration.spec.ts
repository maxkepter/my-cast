import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  INTERNAL_SERVICE_KEY_HEADER,
  INTERNAL_TOKEN_CONTRACT,
  InternalTokenContract,
} from '../internal-com/contracts/internal-com.contract';
import {
  LOCAL_STORAGE_SERVICE,
  LocalStorageService,
} from './local-storage/contracts/local-storage.contract';
import {
  STORAGE_CONTRACT,
  StorageBatchUploadFileItem,
  StorageContract,
} from './cloud-storage/contracts/storage.contract';
import { StorageModule } from './storage.module';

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

describe('Storage Batch Upload Integration (Native fetch + InternalComModule)', () => {
  const INTERNAL_SECRET = 'integration-test-internal-secret-key';
  const UPLOAD_CONCURRENCY = 8;
  const FOLDER_KEY = 'media/item-1/';
  const NODE_ID = 'node-alpha';
  const RETRY_503_KEY = 'media/item-1/segments/part_0003.bin';
  const MISSING_CONFIRM_KEY = 'media/item-1/segments/part_0005.bin';
  const FINAL_SEQUENTIAL_KEY = 'media/item-1/index.manifest';

  let backendServer: Server;
  let s3Server: Server;
  let backendOrigin: string;
  let s3Origin: string;

  let moduleRef: TestingModule;
  let storageContract: StorageContract;
  let localStorageService: LocalStorageService;
  let tokenService: InternalTokenContract;

  let tempDir: string;
  const expectedContents = new Map<string, Buffer>();
  const s3Store = new Map<string, Buffer>();

  // Telemetry captured by the two local HTTP servers
  const presignChunkSizes: number[] = [];
  const confirmCalls: number[] = [];
  let backendAuthFailures = 0;
  let backendAuthenticatedRequests = 0;

  let sawInternalKeyOnS3 = false;
  let activeS3Puts = 0;
  let maxActiveS3Puts = 0;
  let retry503KeyAttempts = 0;
  const retry503Bodies: Buffer[] = [];
  const successfulPutOrder: string[] = [];
  let simulatedMissingOnce = false;

  beforeAll(async () => {
    s3Server = createServer(
      async (req: IncomingMessage, res: ServerResponse) => {
        if (req.headers[INTERNAL_SERVICE_KEY_HEADER] !== undefined) {
          sawInternalKeyOnS3 = true;
        }

        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        if (req.method === 'PUT' && url.pathname.startsWith('/s3/')) {
          const key = decodeURIComponent(url.pathname.slice('/s3/'.length));
          activeS3Puts++;
          if (activeS3Puts > maxActiveS3Puts) {
            maxActiveS3Puts = activeS3Puts;
          }

          try {
            const body = await readRawBody(req);
            // Small yield so concurrent pool workers overlap in flight
            await new Promise((r) => setTimeout(r, 2));

            if (key === RETRY_503_KEY) {
              retry503KeyAttempts++;
              retry503Bodies.push(body);
              if (retry503KeyAttempts === 1) {
                res.statusCode = 503;
                res.end('SlowDown');
                return;
              }
            }

            s3Store.set(key, body);
            successfulPutOrder.push(key);
            res.statusCode = 200;
            res.setHeader('etag', `"etag-${s3Store.size}"`);
            res.end();
          } finally {
            activeS3Puts--;
          }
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

    const s3Port = await listenServer(s3Server);
    s3Origin = `http://127.0.0.1:${s3Port}`;

    backendServer = createServer(
      async (req: IncomingMessage, res: ServerResponse) => {
        const suppliedKey = req.headers[INTERNAL_SERVICE_KEY_HEADER];
        if (!tokenService || !tokenService.verifyKey(suppliedKey)) {
          backendAuthFailures++;
          res.statusCode = 401;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ message: 'Unauthorized internal request' }));
          return;
        }
        backendAuthenticatedRequests++;

        const url = new URL(req.url ?? '/', 'http://127.0.0.1');

        if (
          req.method === 'POST' &&
          url.pathname === '/api/v1/storage/batch-presign-upload'
        ) {
          const body = await readJsonBody<{
            folderKey: string;
            nodeId: string;
            expiresInSeconds?: number;
            items: Array<{ key: string; size: number }>;
          }>(req);

          presignChunkSizes.push(body.items.length);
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
                url: `${s3Origin}/s3/${encodeURIComponent(item.key)}?sig=mock-presign`,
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

          confirmCalls.push(body.keys.length);

          if (
            !simulatedMissingOnce &&
            body.keys.includes(MISSING_CONFIRM_KEY)
          ) {
            simulatedMissingOnce = true;
            s3Store.delete(MISSING_CONFIRM_KEY);
          }

          const missingKeys = body.keys.filter((key) => !s3Store.has(key));
          let totalFolderBytes = 0;
          for (const key of body.keys) {
            const stored = s3Store.get(key);
            if (stored) {
              totalFolderBytes += stored.length;
            }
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

    const backendPort = await listenServer(backendServer);
    backendOrigin = `http://127.0.0.1:${backendPort}`;

    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              BACKEND_URL: backendOrigin,
              INTERNAL_SERVICE_KEY: INTERNAL_SECRET,
              UPLOAD_CONCURRENCY,
              UPLOAD_MAX_PUT_ATTEMPTS: 3,
              UPLOAD_RETRY_BASE_DELAY_MS: 5,
              UPLOAD_CONFIRM_MAX_RETRIES: 2,
            }),
          ],
        }),
        StorageModule,
      ],
    }).compile();

    storageContract = moduleRef.get<StorageContract>(STORAGE_CONTRACT);
    localStorageService = moduleRef.get<LocalStorageService>(
      LOCAL_STORAGE_SERVICE,
    );
    tokenService = moduleRef.get<InternalTokenContract>(
      INTERNAL_TOKEN_CONTRACT,
    );

    tempDir = await localStorageService.createTempDir('storage-batch-integ-');
  });

  afterAll(async () => {
    if (tempDir) {
      await localStorageService.deleteDir(tempDir).catch(() => undefined);
    }
    await moduleRef?.close();
    if (backendServer) {
      await closeServer(backendServer);
    }
    if (s3Server) {
      await closeServer(s3Server);
    }
  });

  it('uploads 1850 files across 1000+850 presign chunks with bounded concurrency, byte-0 503 retry, final sequential ordering, missingKeys recovery, and 0% internal key leakage to S3', async () => {
    const segmentsDir = path.join(tempDir, 'segments');
    await mkdir(segmentsDir, { recursive: true });

    const parallelItems: StorageBatchUploadFileItem[] = [];
    let expectedTotalBytes = 0;

    for (let i = 1; i <= 1849; i++) {
      const padded = String(i).padStart(4, '0');
      const key = `${FOLDER_KEY}segments/part_${padded}.bin`;
      const localPath = path.join(segmentsDir, `part_${padded}.bin`);
      const payload = Buffer.from(
        `neutral-segment-payload-${padded}-byte0-check-data`,
        'utf-8',
      );
      await writeFile(localPath, payload);

      expectedContents.set(key, payload);
      expectedTotalBytes += payload.length;
      parallelItems.push({
        key,
        localPath,
        size: payload.length,
        contentType: 'application/octet-stream',
        cacheControl: 'public, max-age=31536000, immutable',
      });
    }

    const manifestPath = path.join(tempDir, 'index.manifest');
    const manifestPayload = Buffer.from('#MANIFEST\nparts=1849\n', 'utf-8');
    await writeFile(manifestPath, manifestPayload);
    expectedContents.set(FINAL_SEQUENTIAL_KEY, manifestPayload);
    expectedTotalBytes += manifestPayload.length;

    const finalSequentialItems: StorageBatchUploadFileItem[] = [
      {
        key: FINAL_SEQUENTIAL_KEY,
        localPath: manifestPath,
        size: manifestPayload.length,
        contentType: 'application/octet-stream',
        cacheControl: 'public, max-age=3600',
      },
    ];

    const result = await storageContract.uploadFolderBatch({
      folderKey: FOLDER_KEY,
      nodeId: NODE_ID,
      items: parallelItems,
      finalSequentialItems,
      concurrency: UPLOAD_CONCURRENCY,
    });

    // 1. Exact 1000 + 850 presign chunks (+ 1 recovery chunk for missingKeys)
    expect(presignChunkSizes.slice(0, 2)).toEqual([1000, 850]);
    expect(presignChunkSizes).toEqual([1000, 850, 1]);

    // 2. Bounded concurrency observed over real loopback HTTP PUTs
    expect(maxActiveS3Puts).toBeGreaterThan(1);
    expect(maxActiveS3Puts).toBeLessThanOrEqual(UPLOAD_CONCURRENCY);

    // 3. Stream Factory reopened from byte 0 on S3 503
    expect(retry503KeyAttempts).toBe(2);
    expect(retry503Bodies).toHaveLength(2);
    expect(retry503Bodies[0]).toEqual(expectedContents.get(RETRY_503_KEY));
    expect(retry503Bodies[1]).toEqual(expectedContents.get(RETRY_503_KEY));

    // 4. Final sequential item uploaded strictly after all 1849 parallel items
    expect(successfulPutOrder[1849]).toBe(FINAL_SEQUENTIAL_KEY);
    expect(successfulPutOrder.slice(0, 1849)).not.toContain(
      FINAL_SEQUENTIAL_KEY,
    );

    // 5. missingKeys recovery in batch-confirm
    expect(confirmCalls).toEqual([1850, 1850]);
    expect(s3Store.size).toBe(1850);
    expect(s3Store.get(MISSING_CONFIRM_KEY)).toEqual(
      expectedContents.get(MISSING_CONFIRM_KEY),
    );

    // 6. Security boundary: 0% x-internal-service-key to S3, 100% valid on Backend
    expect(sawInternalKeyOnS3).toBe(false);
    expect(backendAuthFailures).toBe(0);
    expect(backendAuthenticatedRequests).toBe(5); // 2 presign + 2 confirm + 1 recovery presign

    // 7. Result summary
    expect(result).toEqual({
      folderKey: FOLDER_KEY,
      nodeId: NODE_ID,
      uploadedCount: 1850,
      totalFolderBytes: expectedTotalBytes,
    });
  }, 60_000);
});

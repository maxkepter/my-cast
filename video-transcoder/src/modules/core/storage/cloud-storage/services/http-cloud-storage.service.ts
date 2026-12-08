import { createReadStream, createWriteStream, ReadStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  INTERNAL_HTTP_CLIENT,
  InternalHttpClientContract,
  InternalRequestBody,
} from '../../../internal-com/contracts/internal-com.contract';
import {
  BatchConfirmUploadInput,
  BatchConfirmUploadResult,
  BatchPresignUploadInput,
  BatchPresignUploadResult,
  BatchUploadFolderInput,
  BatchUploadFolderResult,
  DeleteFolderSubPrefixesInput,
  DeleteFolderSubPrefixesResult,
  PRESIGNED_FETCH_FN,
  StorageBatchUploadFileItem,
  StorageContract,
  StorageExternalFetchFn,
  StoragePresignedDownloadResult,
  StoragePresignedUploadResult,
  StoragePresignedUrlOptions,
  StorageRequestOptions,
  StorageTransferHooks,
  StorageUploadPayload,
  StorageUploadResult,
} from '../contracts/storage.contract';
import {
  StorageClientException,
  StorageConnectionException,
  StorageNotFoundException,
} from '../domain/exceptions/storage-client.exception';

interface PresignedUrlEntry {
  key: string;
  url: string;
  expiresAt: string;
}

interface PoolLifecycleCallbacks {
  onPutStart: () => void;
  onPutEnd: () => void;
  onBackoffStart: () => void;
  onBackoffEnd: () => void;
}

const MAX_PRESIGN_CHUNK_SIZE = 1000;
const MAX_CONFIRM_CHUNK_SIZE = 5000;
const MAX_POOL_CONCURRENCY = 32;
const FINAL_URL_REFRESH_THRESHOLD_MS = 60_000;

function clampInt(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

@Injectable()
export class HttpCloudStorageService implements StorageContract {
  private readonly logger = new Logger(HttpCloudStorageService.name);
  private readonly basePath: string;
  private readonly downloadTimeout: number;
  private readonly presignChunkSize: number;
  private readonly confirmChunkSize: number;
  private readonly defaultConcurrency: number;
  private readonly defaultMaxPutAttempts: number;
  private readonly retryBaseDelayMs: number;
  private readonly defaultMaxConfirmRounds: number;

  constructor(
    @Inject(INTERNAL_HTTP_CLIENT)
    private readonly internalClient: InternalHttpClientContract,
    @Inject(PRESIGNED_FETCH_FN)
    private readonly externalFetch: StorageExternalFetchFn,
    private readonly config: ConfigService,
  ) {
    this.basePath = this.config.get<string>(
      'BACKEND_STORAGE_PREFIX',
      '/api/v1/storage',
    );
    const rawTimeout = this.config.get<number | string>(
      'BACKEND_DOWNLOAD_TIMEOUT',
      0,
    );
    const parsedTimeout = Number(rawTimeout);
    this.downloadTimeout =
      Number.isFinite(parsedTimeout) && parsedTimeout >= 0 ? parsedTimeout : 0;

    this.presignChunkSize = clampInt(
      this.config.get(
        'STORAGE_BATCH_PRESIGN_MAX_ITEMS',
        MAX_PRESIGN_CHUNK_SIZE,
      ),
      MAX_PRESIGN_CHUNK_SIZE,
      1,
      MAX_PRESIGN_CHUNK_SIZE,
    );
    this.confirmChunkSize = clampInt(
      this.config.get('STORAGE_BATCH_CONFIRM_MAX_KEYS', MAX_CONFIRM_CHUNK_SIZE),
      MAX_CONFIRM_CHUNK_SIZE,
      1,
      MAX_CONFIRM_CHUNK_SIZE,
    );
    this.defaultConcurrency = clampInt(
      this.config.get('UPLOAD_CONCURRENCY', 10),
      10,
      1,
      MAX_POOL_CONCURRENCY,
    );
    this.defaultMaxPutAttempts = clampInt(
      this.config.get('UPLOAD_MAX_PUT_ATTEMPTS', 3),
      3,
      1,
      10,
    );
    this.retryBaseDelayMs = clampInt(
      this.config.get('UPLOAD_RETRY_BASE_DELAY_MS', 300),
      300,
      0,
      60_000,
    );
    this.defaultMaxConfirmRounds = clampInt(
      this.config.get('UPLOAD_CONFIRM_MAX_RETRIES', 2),
      2,
      0,
      10,
    );
  }

  async upload(payload: StorageUploadPayload): Promise<StorageUploadResult> {
    const url = `${this.basePath}/upload`;
    const headers = this.buildUploadHeaders(payload);

    try {
      return await this.internalClient.post<StorageUploadResult>(
        url,
        payload.body,
        {
          headers,
        },
      );
    } catch (error) {
      this.handleError(error);
    }
  }

  async delete(storageId: string): Promise<void> {
    const url = `${this.basePath}/${encodeURIComponent(storageId)}`;
    try {
      await this.internalClient.delete(url);
    } catch (error) {
      this.handleError(error, storageId);
    }
  }

  async exists(storageId: string): Promise<boolean> {
    const url = `${this.basePath}/${encodeURIComponent(storageId)}/exists`;
    try {
      const res = await this.internalClient.get<{ exists: boolean }>(url);
      if (res && typeof res.exists === 'boolean') {
        return res.exists;
      }
      return Boolean(res);
    } catch (error: unknown) {
      const status = this.extractStatusCode(error);
      if (status === 404) {
        return false;
      }
      this.handleError(error, storageId);
    }
  }

  async getPresignedDownloadUrl(
    storageId: string,
    expiresIn?: number,
    options?: StorageRequestOptions,
  ): Promise<StoragePresignedDownloadResult> {
    const url = `${this.basePath}/${encodeURIComponent(storageId)}/presigned-download`;
    try {
      return await this.internalClient.get<StoragePresignedDownloadResult>(
        url,
        {
          params: expiresIn !== undefined ? { expiresIn } : undefined,
          signal: options?.signal,
        },
      );
    } catch (error) {
      this.handleError(error, storageId);
    }
  }

  async uploadGetPresignedDownloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    const url = `${this.basePath}/upload-presigned-download`;
    const headers = this.buildUploadHeaders(payload);

    try {
      return await this.internalClient.post<StoragePresignedDownloadResult>(
        url,
        payload.body,
        {
          headers,
          params: expiresIn !== undefined ? { expiresIn } : undefined,
        },
      );
    } catch (error) {
      this.handleError(error);
    }
  }

  async getPresignedUploadUrl(
    storageId: string,
    options?: StoragePresignedUrlOptions,
  ): Promise<StoragePresignedUploadResult> {
    const url = `${this.basePath}/presigned-upload`;
    try {
      return await this.internalClient.post<StoragePresignedUploadResult>(url, {
        storageId,
        options,
      });
    } catch (error) {
      this.handleError(error, storageId);
    }
  }

  async getUrlByStorageId(
    storageId: string,
  ): Promise<StoragePresignedDownloadResult> {
    const url = `${this.basePath}/${encodeURIComponent(storageId)}/url`;
    try {
      return await this.internalClient.get<StoragePresignedDownloadResult>(url);
    } catch (error) {
      this.handleError(error, storageId);
    }
  }

  async downloadToFile(
    storageId: string,
    destinationPath: string,
    hooks?: StorageTransferHooks,
  ): Promise<string> {
    const result = await this.getPresignedDownloadUrl(storageId, undefined, {
      signal: hooks?.signal,
    });
    const url = result?.url;
    if (!url) {
      throw new StorageClientException('Presigned download URL is missing');
    }

    const timeoutSignal =
      this.downloadTimeout > 0
        ? AbortSignal.timeout(this.downloadTimeout)
        : undefined;
    const signal =
      hooks?.signal && timeoutSignal
        ? AbortSignal.any([hooks.signal, timeoutSignal])
        : (hooks?.signal ?? timeoutSignal);

    try {
      const response = await this.externalFetch(url, {
        method: 'GET',
        redirect: 'error',
        signal,
      });

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (response.status === 404) {
          throw new StorageNotFoundException(storageId);
        }
        if (response.status === 429 || response.status >= 500) {
          throw new StorageConnectionException(
            `Download failed with status ${response.status}`,
          );
        }
        throw new StorageClientException(
          `Download failed with status ${response.status}`,
          response.status,
        );
      }

      if (!response.body) {
        throw new StorageConnectionException('Download response body is empty');
      }

      const nodeStream = Readable.fromWeb(
        response.body as unknown as NodeWebReadableStream,
      );
      if (hooks?.onProgress) {
        nodeStream.on('data', (chunk: Buffer | string) => {
          const byteLen =
            typeof chunk === 'string' ? Buffer.byteLength(chunk) : chunk.length;
          hooks.onProgress?.(byteLen, 'download');
        });
      }

      await pipeline(
        nodeStream,
        createWriteStream(destinationPath),
        ...(signal ? [{ signal }] : []),
      );
      return destinationPath;
    } catch (error) {
      await unlink(destinationPath).catch(() => undefined);
      this.handleError(error, storageId);
    }
  }

  async batchPresignUpload(
    input: BatchPresignUploadInput,
    options?: StorageRequestOptions,
  ): Promise<BatchPresignUploadResult> {
    const url = `${this.basePath}/batch-presign-upload`;
    try {
      return await this.internalClient.post<BatchPresignUploadResult>(
        url,
        input as unknown as InternalRequestBody,
        options?.signal ? { signal: options.signal } : undefined,
      );
    } catch (error) {
      this.handleError(error, input.folderKey);
    }
  }

  async batchConfirmUpload(
    input: BatchConfirmUploadInput,
    options?: StorageRequestOptions,
  ): Promise<BatchConfirmUploadResult> {
    const url = `${this.basePath}/batch-confirm`;
    try {
      return await this.internalClient.post<BatchConfirmUploadResult>(
        url,
        input as unknown as InternalRequestBody,
        options?.signal ? { signal: options.signal } : undefined,
      );
    } catch (error) {
      this.handleError(error, input.folderKey);
    }
  }

  async deleteFolderSubPrefixes(
    input: DeleteFolderSubPrefixesInput,
    options?: StorageRequestOptions,
  ): Promise<DeleteFolderSubPrefixesResult> {
    const url = `${this.basePath}/delete-subprefixes`;
    try {
      return await this.internalClient.post<DeleteFolderSubPrefixesResult>(
        url,
        input as unknown as InternalRequestBody,
        options?.signal ? { signal: options.signal } : undefined,
      );
    } catch (error) {
      this.handleError(error, input.folderKey);
    }
  }

  async uploadFolderBatch(
    input: BatchUploadFolderInput,
  ): Promise<BatchUploadFolderResult> {
    const parallelItems = input.items ?? [];
    const finalSequentialItems = input.finalSequentialItems ?? [];
    const orderedPlan = [...parallelItems, ...finalSequentialItems];

    if (orderedPlan.length === 0) {
      return {
        folderKey: input.folderKey,
        nodeId: input.nodeId,
        uploadedCount: 0,
        totalFolderBytes: 0,
      };
    }

    const itemByKey = new Map<string, StorageBatchUploadFileItem>();
    for (const item of orderedPlan) {
      if (itemByKey.has(item.key)) {
        throw new StorageClientException(
          `Duplicate upload key detected: ${item.key}`,
          400,
        );
      }
      itemByKey.set(item.key, item);
    }

    const finalKeySet = new Set(finalSequentialItems.map((item) => item.key));
    const concurrency = clampInt(
      input.concurrency,
      this.defaultConcurrency,
      1,
      MAX_POOL_CONCURRENCY,
    );
    const maxPutAttempts = Math.max(
      1,
      Math.trunc(input.maxPutAttempts ?? this.defaultMaxPutAttempts),
    );
    const maxConfirmRounds = Math.max(
      0,
      Math.trunc(input.maxConfirmRounds ?? this.defaultMaxConfirmRounds),
    );
    const hooks = input.hooks;
    const signal = hooks?.signal;

    const heldFinalUrls = new Map<string, PresignedUrlEntry>();

    // Phase 1: Chunked presign (<= 1000) & bounded parallel PUTs; hold finalSequentialItems URLs aside
    for (const chunk of chunkArray(orderedPlan, this.presignChunkSize)) {
      this.throwIfAborted(signal);
      await hooks?.beforeControlPlaneCall?.('batchPresignUpload');

      const presignRes = await this.batchPresignUpload(
        {
          folderKey: input.folderKey,
          nodeId: input.nodeId,
          expiresInSeconds: input.expiresInSeconds,
          items: chunk.map((item) => ({ key: item.key, size: item.size })),
        },
        { signal },
      );

      const urlMap = this.indexPresignedUrls(presignRes.urls, chunk);
      const chunkParallel: StorageBatchUploadFileItem[] = [];

      for (const item of chunk) {
        if (finalKeySet.has(item.key)) {
          heldFinalUrls.set(item.key, urlMap.get(item.key)!);
        } else {
          chunkParallel.push(item);
        }
      }

      if (chunkParallel.length > 0) {
        await this.runBoundedUploadPool(
          chunkParallel,
          urlMap,
          concurrency,
          maxPutAttempts,
          hooks,
        );
      }
    }

    // Phase 2: Upload finalSequentialItems strictly after 100% of parallelItems succeed
    for (const finalItem of finalSequentialItems) {
      this.throwIfAborted(signal);
      let entry = heldFinalUrls.get(finalItem.key);

      if (
        !entry ||
        this.isExpiringSoon(entry.expiresAt, FINAL_URL_REFRESH_THRESHOLD_MS)
      ) {
        await hooks?.beforeControlPlaneCall?.('batchPresignUpload');
        const freshRes = await this.batchPresignUpload(
          {
            folderKey: input.folderKey,
            nodeId: input.nodeId,
            expiresInSeconds: input.expiresInSeconds,
            items: [{ key: finalItem.key, size: finalItem.size }],
          },
          { signal },
        );
        const freshMap = this.indexPresignedUrls(freshRes.urls, [finalItem]);
        entry = freshMap.get(finalItem.key)!;
      }

      await this.putSingleItemWithRetry(
        finalItem,
        entry,
        maxPutAttempts,
        signal,
        hooks,
      );
    }

    // Phase 3: Batch confirm (<= 5000 keys/chunk) & missingKeys recovery loop (<= maxConfirmRounds)
    const allKeys = orderedPlan.map((item) => item.key);
    for (let round = 0; round <= maxConfirmRounds; round++) {
      this.throwIfAborted(signal);
      await hooks?.beforeControlPlaneCall?.('batchConfirmUpload');

      const missingKeySet = new Set<string>();
      let totalFolderBytes = 0;

      for (const keyChunk of chunkArray(allKeys, this.confirmChunkSize)) {
        const confirmRes = await this.batchConfirmUpload(
          {
            folderKey: input.folderKey,
            nodeId: input.nodeId,
            keys: keyChunk,
          },
          { signal },
        );
        totalFolderBytes = Math.max(
          totalFolderBytes,
          confirmRes.totalFolderBytes ?? 0,
        );
        for (const missingKey of confirmRes.missingKeys ?? []) {
          missingKeySet.add(missingKey);
        }
      }

      if (missingKeySet.size === 0) {
        return {
          folderKey: input.folderKey,
          nodeId: input.nodeId,
          uploadedCount: orderedPlan.length,
          totalFolderBytes,
        };
      }

      if (round === maxConfirmRounds) {
        throw new StorageConnectionException(
          `Batch confirm still missing ${missingKeySet.size} keys after ${maxConfirmRounds} recovery rounds`,
        );
      }

      const missingParallel: StorageBatchUploadFileItem[] = [];
      const missingFinal: StorageBatchUploadFileItem[] = [];
      for (const missingKey of missingKeySet) {
        const item = itemByKey.get(missingKey);
        if (!item) {
          throw new StorageConnectionException(
            `Batch confirm returned unknown missing key: ${missingKey}`,
          );
        }
        if (finalKeySet.has(missingKey)) {
          missingFinal.push(item);
        } else {
          missingParallel.push(item);
        }
      }

      const missingOrdered = [...missingParallel, ...missingFinal];
      const recoveryUrls = new Map<string, PresignedUrlEntry>();

      for (const chunk of chunkArray(missingOrdered, this.presignChunkSize)) {
        this.throwIfAborted(signal);
        await hooks?.beforeControlPlaneCall?.('batchPresignUpload');
        const presignRes = await this.batchPresignUpload(
          {
            folderKey: input.folderKey,
            nodeId: input.nodeId,
            expiresInSeconds: input.expiresInSeconds,
            items: chunk.map((item) => ({ key: item.key, size: item.size })),
          },
          { signal },
        );
        const chunkMap = this.indexPresignedUrls(presignRes.urls, chunk);
        for (const [k, v] of chunkMap.entries()) {
          recoveryUrls.set(k, v);
        }
      }

      if (missingParallel.length > 0) {
        await this.runBoundedUploadPool(
          missingParallel,
          recoveryUrls,
          concurrency,
          maxPutAttempts,
          hooks,
        );
      }
      for (const finalItem of missingFinal) {
        this.throwIfAborted(signal);
        await this.putSingleItemWithRetry(
          finalItem,
          recoveryUrls.get(finalItem.key)!,
          maxPutAttempts,
          signal,
          hooks,
        );
      }
    }

    throw new StorageConnectionException('Batch upload confirmation exhausted');
  }

  async getPresignedDowloadUrl(
    storageId: string,
    expiresIn?: number,
    options?: StorageRequestOptions,
  ): Promise<StoragePresignedDownloadResult> {
    return this.getPresignedDownloadUrl(storageId, expiresIn, options);
  }

  async uploadGetPresignedDowloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    return this.uploadGetPresignedDownloadUrl(payload, expiresIn);
  }

  private async runBoundedUploadPool(
    items: StorageBatchUploadFileItem[],
    urlMap: Map<string, PresignedUrlEntry>,
    concurrency: number,
    maxPutAttempts: number,
    hooks?: StorageTransferHooks,
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    const poolController = new AbortController();
    const effectiveSignal = hooks?.signal
      ? AbortSignal.any([hooks.signal, poolController.signal])
      : poolController.signal;

    let cursor = 0;
    let firstError: unknown = null;
    let inFlightPuts = 0;
    let backoffSleepers = 0;
    let stallPausedByPool = false;

    const syncStallTimer = () => {
      if (backoffSleepers > 0 && inFlightPuts === 0) {
        if (!stallPausedByPool) {
          stallPausedByPool = true;
          hooks?.pauseStall?.();
        }
      } else if (stallPausedByPool) {
        stallPausedByPool = false;
        hooks?.resumeStall?.();
      }
    };

    const lifecycle: PoolLifecycleCallbacks = {
      onPutStart: () => {
        inFlightPuts++;
        syncStallTimer();
      },
      onPutEnd: () => {
        inFlightPuts = Math.max(0, inFlightPuts - 1);
        syncStallTimer();
      },
      onBackoffStart: () => {
        backoffSleepers++;
        syncStallTimer();
      },
      onBackoffEnd: () => {
        backoffSleepers = Math.max(0, backoffSleepers - 1);
        syncStallTimer();
      },
    };

    const worker = async () => {
      while (!firstError && !effectiveSignal.aborted) {
        const idx = cursor++;
        if (idx >= items.length) {
          break;
        }
        const item = items[idx];
        const entry = urlMap.get(item.key)!;
        try {
          await this.putSingleItemWithRetry(
            item,
            entry,
            maxPutAttempts,
            effectiveSignal,
            hooks,
            lifecycle,
          );
        } catch (error) {
          if (!firstError) {
            firstError = error;
            poolController.abort(error);
          }
          break;
        }
      }
    };

    try {
      const workerCount = Math.min(concurrency, items.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    } finally {
      if (stallPausedByPool) {
        stallPausedByPool = false;
        hooks?.resumeStall?.();
      }
    }

    if (firstError) {
      throw firstError;
    }
    this.throwIfAborted(hooks?.signal);
  }

  private async putSingleItemWithRetry(
    item: StorageBatchUploadFileItem,
    entry: PresignedUrlEntry,
    maxPutAttempts: number,
    signal?: AbortSignal,
    hooks?: StorageTransferHooks,
    lifecycle?: PoolLifecycleCallbacks,
  ): Promise<void> {
    for (let attempt = 1; attempt <= maxPutAttempts; attempt++) {
      this.throwIfAborted(signal);
      let nodeStream: ReadStream | undefined;
      let putEnded = false;
      const endPut = () => {
        if (!putEnded) {
          putEnded = true;
          lifecycle?.onPutEnd();
        }
      };

      lifecycle?.onPutStart();
      try {
        nodeStream = createReadStream(item.localPath);
        if (hooks?.onProgress) {
          nodeStream.on('data', (chunk: Buffer | string) => {
            const byteLen =
              typeof chunk === 'string'
                ? Buffer.byteLength(chunk)
                : chunk.length;
            hooks.onProgress?.(byteLen, item.key);
          });
        }

        const headers: Record<string, string> = {
          'content-type': item.contentType,
          'content-length': String(item.size),
        };
        if (item.cacheControl) {
          headers['cache-control'] = item.cacheControl;
        }

        const response = await this.externalFetch(entry.url, {
          method: 'PUT',
          headers,
          body: Readable.toWeb(nodeStream) as unknown as BodyInit,
          duplex: 'half',
          redirect: 'error',
          signal,
        } as RequestInit);

        if (response.ok) {
          await response.body?.cancel().catch(() => undefined);
          endPut();
          return;
        }

        const responseText = await response.text().catch(() => '');
        const isExpiredPresign =
          response.status === 403 &&
          (this.isExpired(entry.expiresAt) ||
            responseText.includes('Request has expired'));

        if (isExpiredPresign) {
          throw new StorageConnectionException(
            `Presigned upload URL expired (403) for key ${item.key}`,
          );
        }

        if (response.status === 404) {
          throw new StorageNotFoundException(item.key);
        }

        if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 429
        ) {
          throw new StorageClientException(
            `Upload failed with status ${response.status}`,
            response.status,
          );
        }

        throw new StorageConnectionException(
          `Upload failed with status ${response.status}`,
        );
      } catch (error) {
        nodeStream?.destroy();
        endPut();

        if (signal?.aborted) {
          throw this.createAbortError(signal.reason);
        }

        if (
          error instanceof StorageClientException &&
          !(error instanceof StorageConnectionException)
        ) {
          throw error;
        }

        if (
          error instanceof StorageConnectionException &&
          error.message.includes('expired')
        ) {
          throw error;
        }

        if (attempt >= maxPutAttempts) {
          if (error instanceof StorageConnectionException) {
            throw error;
          }
          throw new StorageConnectionException(
            this.extractSafeErrorMessage(error),
            error,
          );
        }

        const jitter = Math.random() * this.retryBaseDelayMs;
        const delayMs = this.retryBaseDelayMs * 2 ** (attempt - 1) + jitter;
        lifecycle?.onBackoffStart();
        try {
          await this.abortableSleep(delayMs, signal);
        } finally {
          lifecycle?.onBackoffEnd();
        }
      }
    }
  }

  private indexPresignedUrls(
    urls: PresignedUrlEntry[],
    expectedItems: StorageBatchUploadFileItem[],
  ): Map<string, PresignedUrlEntry> {
    const map = new Map<string, PresignedUrlEntry>();
    for (const entry of urls ?? []) {
      map.set(entry.key, entry);
    }
    for (const item of expectedItems) {
      if (!map.has(item.key)) {
        throw new StorageConnectionException(
          `Missing presigned URL for key: ${item.key}`,
        );
      }
    }
    return map;
  }

  private isExpired(expiresAt: string): boolean {
    const expiresMs = Date.parse(expiresAt);
    return Number.isFinite(expiresMs) && Date.now() >= expiresMs;
  }

  private isExpiringSoon(expiresAt: string, thresholdMs: number): boolean {
    const expiresMs = Date.parse(expiresAt);
    if (!Number.isFinite(expiresMs)) {
      return false;
    }
    return expiresMs - Date.now() < thresholdMs;
  }

  private throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw this.createAbortError(signal.reason);
    }
  }

  private createAbortError(reason: unknown): Error {
    if (reason instanceof StorageClientException) {
      return reason;
    }
    return new StorageConnectionException(
      typeof reason === 'string'
        ? reason
        : reason instanceof Error
          ? reason.message
          : 'Storage transfer aborted',
      reason,
    );
  }

  private abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0) {
      return Promise.resolve();
    }
    this.throwIfAborted(signal);
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);

      const onAbort = () => {
        clearTimeout(timer);
        reject(this.createAbortError(signal?.reason));
      };

      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  private buildUploadHeaders(
    payload: StorageUploadPayload,
  ): Record<string, string> {
    const headers: Record<string, string> = {
      'x-storage-key': payload.key,
    };
    if (payload.contentType) {
      headers['content-type'] = payload.contentType;
    }
    if (payload.contentLength !== undefined) {
      headers['content-length'] = String(payload.contentLength);
    }
    if (payload.originalName) {
      headers['x-original-name'] = payload.originalName;
    }
    if (payload.cacheControl) {
      headers['x-cache-control'] = payload.cacheControl;
    }
    if (payload.metadata) {
      headers['x-metadata'] = JSON.stringify(payload.metadata);
    }
    return headers;
  }

  private extractStatusCode(error: unknown): number | undefined {
    const err = error as
      | { response?: { status?: number }; status?: number; statusCode?: number }
      | undefined;
    return err?.response?.status ?? err?.status ?? err?.statusCode;
  }

  private extractSafeErrorMessage(error: unknown): string {
    const err = error as
      | {
          response?: { data?: { message?: string } };
          data?: { message?: string };
          message?: string;
        }
      | undefined;
    const raw =
      err?.response?.data?.message ||
      err?.data?.message ||
      err?.message ||
      'Storage request failed';
    return raw.replace(/https?:\/\/[^\s]+/gi, '[redacted-url]');
  }

  private handleError(error: unknown, storageId?: string): never {
    if (error instanceof StorageClientException) {
      throw error;
    }

    const status = this.extractStatusCode(error);
    const message = this.extractSafeErrorMessage(error);
    const errObj = error as { code?: string; name?: string } | undefined;

    if (status === 404 && storageId) {
      throw new StorageNotFoundException(storageId, error);
    }

    const isNetworkOr5xx =
      typeof status !== 'number' ||
      status === 429 ||
      status >= 500 ||
      errObj?.name === 'AbortError' ||
      errObj?.name === 'TimeoutError' ||
      errObj?.code === 'ECONNREFUSED' ||
      errObj?.code === 'ECONNABORTED' ||
      errObj?.code === 'ECONNRESET' ||
      errObj?.code === 'ETIMEDOUT';

    if (isNetworkOr5xx) {
      throw new StorageConnectionException(message, error);
    }

    throw new StorageClientException(message, status, error);
  }
}

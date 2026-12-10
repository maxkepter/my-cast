/*
https://docs.nestjs.com/providers#services
*/

import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import {
  StorageContract,
  StorageBatchPublicPresignInput,
  StorageUploadPayload,
  StorageUploadResult,
  StoragePresignedUrlOptions,
  StoragePresignedDownloadResult,
  StoragePresignedUploadResult,
} from '../contracts/storage.contract';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Like, Repository } from 'typeorm';
import { StorageObject } from '../domain/entities/storage.entity';
import { StorageObjectStatus } from '../domain/enums/storage-object-status.enum';
import { StoragePoolManagerPort } from '../application/ports/storage-pool-manager.port';
import { StorageKeyValidationPolicy } from '../domain/policies/storage-key-validation.policy';
import {
  InvalidStorageInputException,
  StorageNodeNotFoundException,
  StorageNodeUnreachableException,
  StorageNodePinConflictException,
  StorageNodeQuotaExceededException,
} from '../domain/exceptions';
import {
  StorageFolderConfirmInput,
  StorageFolderConfirmResult,
} from '../contracts/storage.contract';

import { ConfigService } from '@nestjs/config';
import {
  StorageInternalContract,
  BatchPresignUploadInput,
  BatchPresignUploadResult,
  BatchConfirmUploadInput,
  BatchConfirmUploadResult,
  DeleteFolderSubPrefixesInput,
  DeleteFolderSubPrefixesResult,
} from '../application/ports/storage-internal.port';

const MAX_PRESIGNED_UPLOAD_BYTES = 104_857_600;
const DEFAULT_MAX_TEXT_READ_BYTES = 2 * 1024 * 1024;
const DEFAULT_PRESIGN_DOWNLOAD_TTL_SECONDS = 3600;

@Injectable()
export class S3StorageService
  implements StorageContract, StorageInternalContract
{
  constructor(
    private readonly client: S3Client | undefined,
    private readonly bucket: string | undefined,
    private readonly storageRepo: Repository<StorageObject>,
    @Optional() private readonly pool?: StoragePoolManagerPort,
    @Optional()
    private readonly nodeRepository?: import('../domain/repositories/storage-node.repository.interface').StorageNodeRepository,
    @Optional() private readonly keyPolicy?: StorageKeyValidationPolicy,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private resolveNode(
    nodeId?: string,
    usePublicClient = false,
  ): {
    client: S3Client;
    bucket: string;
    nodeId: string;
  } {
    if (this.pool) {
      const config = nodeId
        ? 'getNodeConfig' in this.pool &&
          typeof this.pool.getNodeConfig === 'function'
          ? this.pool.getNodeConfig(nodeId)
          : this.pool.getHealthyClients().find((node) => node.nodeId === nodeId)
              ?.config
        : this.pool.selectNode();
      if (!config)
        throw new Error(`No healthy storage node for ${nodeId ?? 'upload'}`);
      const client =
        usePublicClient &&
        'getPublicClientForNode' in this.pool &&
        typeof this.pool.getPublicClientForNode === 'function'
          ? this.pool.getPublicClientForNode(config.nodeId)
          : this.pool.getClientForNode(config.nodeId);
      return {
        client,
        bucket: config.bucket,
        nodeId: config.nodeId,
      };
    }
    if (!this.client || !this.bucket)
      throw new Error('Storage client is not configured');
    return { client: this.client, bucket: this.bucket, nodeId: '' };
  }

  private resolvePublicPresignNode(nodeId?: string): {
    client: S3Client;
    bucket: string;
    nodeId: string;
  } {
    return this.resolveNode(nodeId, true);
  }

  private resolveDownloadTtl(expiresIn?: number): number {
    if (expiresIn !== undefined) {
      return expiresIn;
    }
    return (
      Number(
        this.config?.get('STORAGE_PRESIGN_DOWNLOAD_TTL_SECONDS') ??
          DEFAULT_PRESIGN_DOWNLOAD_TTL_SECONDS,
      ) || DEFAULT_PRESIGN_DOWNLOAD_TTL_SECONDS
    );
  }

  private async resolveStorageNode(
    storageId: string,
    usePublicClient = false,
  ): Promise<{ client: S3Client; bucket: string; nodeId: string }> {
    let storage = await this.storageRepo.findOne({
      where: { storageKey: storageId },
    });
    if (!storage) {
      try {
        const candidates = (
          this.keyPolicy ?? new StorageKeyValidationPolicy()
        ).extractCandidateFolderKeys(storageId);
        if (
          candidates.length > 0 &&
          typeof this.storageRepo.find === 'function'
        ) {
          const rows = await this.storageRepo.find({
            where: candidates.map((storageKey) => ({ storageKey })),
          });
          if (rows?.length) {
            const byKey = new Map(rows.map((row) => [row.storageKey, row]));
            for (const candidate of candidates) {
              const matched = byKey.get(candidate);
              if (matched) {
                storage = matched;
                break;
              }
            }
          }
        }
      } catch (error) {
        if (!(error instanceof InvalidStorageInputException)) throw error;
      }
    }
    if (!storage)
      throw new NotFoundException(`Storage with ID ${storageId} not found`);
    return this.resolveNode(storage.storageNodeId ?? undefined, usePublicClient);
  }

  async getUrlByStorageId(
    storageId: string,
  ): Promise<StoragePresignedDownloadResult> {
    await this.resolveStorageNode(storageId);
    return this.getPresignedDownloadUrl(storageId);
  }

  private hasConfiguredStorage(): boolean {
    return Boolean(this.pool || (this.client && this.bucket));
  }

  private isS3NotFoundError(error: unknown): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    const candidate = error as {
      name?: string;
      Code?: string;
      $metadata?: { httpStatusCode?: number };
    };
    return (
      candidate.name === 'NotFound' ||
      candidate.name === 'NoSuchKey' ||
      candidate.Code === 'NotFound' ||
      candidate.Code === 'NoSuchKey' ||
      candidate.$metadata?.httpStatusCode === 404
    );
  }

  async updateStorageEntityStatus(
    storageKey: string,
    status: StorageObjectStatus,
  ): Promise<StorageUploadResult> {
    const storage = await this.storageRepo.findOne({
      where: { storageKey },
    });
    if (!storage) {
      throw new NotFoundException(`Storage with ID ${storageKey} not found`);
    }

    if (status === StorageObjectStatus.READY && this.hasConfiguredStorage()) {
      const node = this.resolveNode(storage.storageNodeId || undefined);
      let headResult: { ETag?: string; ContentLength?: number };
      try {
        headResult = await node.client.send(
          new HeadObjectCommand({
            Bucket: node.bucket,
            Key: storageKey,
          }),
        );
      } catch (error) {
        if (this.isS3NotFoundError(error)) {
          throw new NotFoundException(
            `Uploaded object ${storageKey} not found in storage`,
          );
        }
        throw error;
      }

      if (
        headResult?.ContentLength !== undefined &&
        headResult.ContentLength > MAX_PRESIGNED_UPLOAD_BYTES
      ) {
        throw new PayloadTooLargeException(
          `Uploaded object ${storageKey} exceeds maximum allowed size`,
        );
      }

      if (headResult?.ETag) {
        storage.etag = headResult.ETag.replace(/"/g, '');
      }
      if (headResult?.ContentLength !== undefined) {
        storage.size = String(headResult.ContentLength);
      }
    }

    storage.status = status;
    const entity = await this.storageRepo.save(storage);

    return {
      storageId: entity.storageKey,
      key: entity.storageKey,
      etag: entity.etag ?? '',
      originalName: entity.originName,
      ...(entity.storageNodeId ? { nodeId: entity.storageNodeId } : {}),
    };
  }

  async upload(payload: StorageUploadPayload): Promise<StorageUploadResult> {
    const node = this.resolveNode();
    const command = new PutObjectCommand({
      Bucket: node.bucket,
      Key: payload.key,
      Body: payload.body,
      ContentType: payload.contentType,
      ContentLength: payload.contentLength,
      CacheControl: payload.cacheControl,
      Metadata: payload.metadata,
    });

    const result = await node.client.send(command);
    const etag = (result.ETag ?? '').replace(/"/g, '');

    const record = StorageObject.create({
      storageKey: payload.key,
      originName: payload.originalName,
      bucket: node.bucket,
      contentType: payload.contentType,
      size: payload.contentLength,
      etag,
    });
    record.storageNodeId = node.nodeId;
    const entity = await this.storageRepo.save(record);

    return {
      storageId: entity.storageKey,
      key: entity.storageKey,
      etag,
      originalName: payload.originalName,
    };
  }

  async delete(storageId: string): Promise<void> {
    const isPrefix = storageId.endsWith('/');
    const prefix = isPrefix
      ? (
          this.keyPolicy ?? new StorageKeyValidationPolicy()
        ).validateDeletePrefix(storageId)
      : (this.keyPolicy ?? new StorageKeyValidationPolicy()).normalize(
          storageId,
        );
    const rows = await this.storageRepo.find({
      where: storageId.endsWith('/')
        ? [
            { storageKey: prefix },
            { storageKey: Like(`${prefix.replace(/[\\%_]/g, '\\$&')}%`) },
          ]
        : { storageKey: prefix },
    });
    const row = rows[0];
    if (!row) return;
    if (rows.some((item) => item.storageNodeId !== row.storageNodeId))
      throw new StorageNodePinConflictException(
        'Folder rows span multiple storage nodes',
      );
    if (this.pool && !row.storageNodeId)
      throw new StorageNodeNotFoundException('');
    const node = this.resolveNode(row.storageNodeId ?? undefined);
    if (!isPrefix) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await node.client.send(
            new DeleteObjectCommand({ Bucket: node.bucket, Key: storageId }),
          );
          break;
        } catch (error) {
          if (this.isS3NotFoundError(error)) break;
          const status = (error as { $metadata?: { httpStatusCode?: number } })
            ?.$metadata?.httpStatusCode;
          if (attempt === 2 || (status !== undefined && status < 500))
            throw error;
          await new Promise((resolve) =>
            setTimeout(resolve, 20 * 2 ** attempt + Math.random() * 20),
          );
        }
      }
      await this.storageRepo.delete({ storageKey: storageId });
    } else {
      let token: string | undefined;
      do {
        const page = await node.client.send(
          new ListObjectsV2Command({
            Bucket: node.bucket,
            Prefix: prefix,
            ContinuationToken: token,
          }),
        );
        const contents = page.Contents ?? [];
        for (let start = 0; start < contents.length; start += 1000) {
          const chunk = contents
            .slice(start, start + 1000)
            .filter((item) => item.Key)
            .map((item) => ({ Key: item.Key! }));
          for (let attempt = 0; attempt < 3 && chunk.length; attempt++) {
            const result = await node.client.send(
              new DeleteObjectsCommand({
                Bucket: node.bucket,
                Delete: { Objects: [...chunk], Quiet: true },
              }),
            );
            const errors = result.Errors ?? [];
            if (!errors.length) break;
            const failed = new Set(errors.map((item) => item.Key));
            chunk.splice(
              0,
              chunk.length,
              ...chunk.filter((item) => failed.has(item.Key)),
            );
            if (attempt === 2)
              throw new Error(`Failed to delete ${chunk.length} S3 objects`);
            await new Promise((resolve) =>
              setTimeout(resolve, 20 * 2 ** attempt + Math.random() * 20),
            );
          }
        }
        if (page.IsTruncated && !page.NextContinuationToken)
          throw new Error('S3 pagination token missing');
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      await this.storageRepo
        .createQueryBuilder()
        .delete()
        .where('"storageKey" = :prefix OR "storageKey" LIKE :like', {
          prefix,
          like: `${prefix.replace(/[\\%_]/g, '\\$&')}%`,
        })
        .execute();
    }
    if (row.storageNodeId && this.nodeRepository) {
      const usedBytes = await this.nodeRepository.syncUsedBytes(
        row.storageNodeId,
      );
      this.pool?.updateCachedUsedBytes(row.storageNodeId, usedBytes);
    }
  }

  async exists(storageId: string): Promise<boolean> {
    try {
      const node = await this.resolveStorageNode(storageId);
      await node.client.send(
        new HeadObjectCommand({
          Bucket: node.bucket,
          Key: storageId,
        }),
      );

      return true;
    } catch {
      return false;
    }
  }

  async getPresignedDownloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    const node = await this.resolveStorageNode(storageId);
    const command = new GetObjectCommand({
      Bucket: node.bucket,
      Key: storageId,
    });

    const url = await getSignedUrl(node.client, command, {
      expiresIn: expiresIn ?? 3600,
    });

    return { storageId, key: storageId, url, expiresIn: expiresIn ?? 3600 };
  }

  async readObjectText(
    storageId: string,
    maxBytes = DEFAULT_MAX_TEXT_READ_BYTES,
  ): Promise<string> {
    if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
      throw new InvalidStorageInputException('Invalid maxBytes limit');
    }
    const node = await this.resolveStorageNode(storageId);
    let response: {
      ContentLength?: number;
      Body?: unknown;
    };
    try {
      response = await node.client.send(
        new GetObjectCommand({
          Bucket: node.bucket,
          Key: storageId,
        }),
      );
    } catch (error) {
      if (this.isS3NotFoundError(error)) {
        throw new NotFoundException(`Storage object ${storageId} not found`);
      }
      throw error;
    }

    if (
      response.ContentLength !== undefined &&
      response.ContentLength > maxBytes
    ) {
      (response.Body as { destroy?: () => void } | undefined)?.destroy?.();
      throw new PayloadTooLargeException(
        `Storage object ${storageId} exceeds ${maxBytes} bytes`,
      );
    }

    const body = response.Body;
    if (!body) {
      return '';
    }

    if (Symbol.asyncIterator in (body as object)) {
      const chunks: Buffer[] = [];
      let totalBytes = 0;
      for await (const chunk of body as AsyncIterable<
        Uint8Array | Buffer | string
      >) {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : typeof chunk === 'string'
            ? Buffer.from(chunk, 'utf-8')
            : Buffer.from(chunk);
        totalBytes += buf.byteLength;
        if (totalBytes > maxBytes) {
          (body as { destroy?: () => void }).destroy?.();
          throw new PayloadTooLargeException(
            `Storage object ${storageId} exceeds ${maxBytes} bytes`,
          );
        }
        chunks.push(buf);
      }
      return Buffer.concat(chunks, totalBytes).toString('utf-8');
    }

    if (
      typeof (
        body as { transformToByteArray?: () => Promise<Uint8Array> }
      ).transformToByteArray === 'function'
    ) {
      const bytes = await (
        body as { transformToByteArray: () => Promise<Uint8Array> }
      ).transformToByteArray();
      if (bytes.byteLength > maxBytes) {
        throw new PayloadTooLargeException(
          `Storage object ${storageId} exceeds ${maxBytes} bytes`,
        );
      }
      return Buffer.from(bytes).toString('utf-8');
    }

    if (
      typeof (
        body as { transformToString?: (encoding?: string) => Promise<string> }
      ).transformToString === 'function'
    ) {
      const text = await (
        body as { transformToString: (encoding?: string) => Promise<string> }
      ).transformToString('utf-8');
      if (Buffer.byteLength(text, 'utf-8') > maxBytes) {
        throw new PayloadTooLargeException(
          `Storage object ${storageId} exceeds ${maxBytes} bytes`,
        );
      }
      return text;
    }

    const text = String(body);
    if (Buffer.byteLength(text, 'utf-8') > maxBytes) {
      throw new PayloadTooLargeException(
        `Storage object ${storageId} exceeds ${maxBytes} bytes`,
      );
    }
    return text;
  }

  async getPublicPresignedDownloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    const node = await this.resolveStorageNode(storageId, true);
    const ttl = this.resolveDownloadTtl(expiresIn);
    const command = new GetObjectCommand({
      Bucket: node.bucket,
      Key: storageId,
    });

    const url = await getSignedUrl(node.client, command, {
      expiresIn: ttl,
    });

    return { storageId, key: storageId, url, expiresIn: ttl };
  }

  async batchGetPublicPresignedDownloadUrls(
    input: StorageBatchPublicPresignInput,
  ): Promise<Record<string, string>> {
    const policy = this.keyPolicy ?? new StorageKeyValidationPolicy();
    const folderKey = policy.validateFolderKey(input.folderKey);
    const uniqueKeys = [...new Set(input.keys)];
    for (const key of uniqueKeys) {
      policy.assertKeyInFolder(key, folderKey);
    }
    if (!uniqueKeys.length) {
      return {};
    }
    const record = await this.storageRepo.findOne({
      where: { storageKey: folderKey },
    });
    if (!record) {
      throw new NotFoundException(`Storage folder ${folderKey} not found`);
    }
    if (this.pool && !record.storageNodeId) {
      throw new StorageNodeNotFoundException('');
    }
    const node = this.resolvePublicPresignNode(
      record.storageNodeId ?? undefined,
    );
    const ttl = this.resolveDownloadTtl(input.expiresIn);
    const entries = await Promise.all(
      uniqueKeys.map(async (key) => {
        const url = await getSignedUrl(
          node.client,
          new GetObjectCommand({
            Bucket: node.bucket,
            Key: key,
          }),
          { expiresIn: ttl },
        );
        return [key, url] as const;
      }),
    );
    return Object.fromEntries(entries);
  }

  async uploadGetPresignedDownloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    const uploadResponse = await this.upload(payload);
    return this.getPresignedDownloadUrl(uploadResponse.storageId, expiresIn);
  }

  // Backwards compatibility alias
  async getPresignedDowloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    return this.getPresignedDownloadUrl(storageId, expiresIn);
  }

  // Backwards compatibility alias
  async uploadGetPresignedDowloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult> {
    return this.uploadGetPresignedDownloadUrl(payload, expiresIn);
  }

  async confirmFolderUpload(
    input: StorageFolderConfirmInput,
  ): Promise<StorageFolderConfirmResult> {
    const policy = this.keyPolicy ?? new StorageKeyValidationPolicy();
    const folderKey = policy.validateFolderKey(input.folderKey);
    if (!input.requiredKeys.length)
      throw new InvalidStorageInputException('Invalid folder or required keys');
    for (const key of input.requiredKeys) {
      policy.assertKeyInFolder(key, folderKey);
    }
    const record = await this.storageRepo.findOne({
      where: { storageKey: folderKey },
    });
    if (!record || !record.storageNodeId)
      throw new StorageNodeNotFoundException(record?.storageNodeId ?? '');
    const node = this.resolveNode(record.storageNodeId);
    const seen = new Set<string>();
    let totalBytes = 0;
    let token: string | undefined;
    do {
      const page = await node.client.send(
        new ListObjectsV2Command({
          Bucket: node.bucket,
          Prefix: input.folderKey,
          ContinuationToken: token,
        }),
      );
      for (const item of page.Contents ?? []) {
        if (item.Key) seen.add(item.Key);
        if ((item.Size ?? 0) > MAX_PRESIGNED_UPLOAD_BYTES)
          throw new PayloadTooLargeException(
            'Uploaded object exceeds maximum allowed size',
          );
        totalBytes += item.Size ?? 0;
      }
      if (page.IsTruncated && !page.NextContinuationToken)
        throw new Error('S3 pagination token missing');
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    if (input.requiredKeys.some((key) => !seen.has(key)))
      throw new NotFoundException('Required uploaded object missing');
    record.size = String(totalBytes);
    record.status = StorageObjectStatus.READY;
    await this.storageRepo.save(record);
    if (this.nodeRepository) {
      const used = await this.nodeRepository.syncUsedBytes(
        record.storageNodeId,
      );
      this.pool?.updateCachedUsedBytes(record.storageNodeId, used);
    }
    return {
      folderKey: input.folderKey,
      nodeId: record.storageNodeId,
      etag: record.etag ?? '',
      totalBytes,
    };
  }

  async batchPresignUpload(
    input: BatchPresignUploadInput,
  ): Promise<BatchPresignUploadResult> {
    const policy = this.keyPolicy ?? new StorageKeyValidationPolicy();
    const folderKey = policy.validateFolderKey(input.folderKey);
    const maxItems =
      Number(this.config?.get('STORAGE_BATCH_PRESIGN_MAX_ITEMS') ?? 1000) ||
      1000;
    const maxBytes =
      Number(
        this.config?.get('MAX_PRESIGNED_UPLOAD_BYTES') ??
          MAX_PRESIGNED_UPLOAD_BYTES,
      ) || MAX_PRESIGNED_UPLOAD_BYTES;
    if (!input.items.length || input.items.length > maxItems) {
      throw new InvalidStorageInputException(
        `Batch must contain 1 to ${maxItems} items`,
      );
    }
    const seen = new Set<string>();
    const totalBytes = input.items.reduce((sum, item) => sum + item.size, 0);
    for (const item of input.items) {
      if (item.size <= 0 || seen.has(item.key)) {
        throw new InvalidStorageInputException(
          'Invalid or duplicate batch upload key',
        );
      }
      policy.assertKeyInFolder(item.key, folderKey);
      if (item.size > maxBytes) {
        throw new PayloadTooLargeException(
          `Upload item ${item.key} exceeds maximum allowed size`,
        );
      }
      seen.add(item.key);
    }
    const existingFolder = await this.storageRepo.findOne({
      where: { storageKey: folderKey },
    });
    if (
      existingFolder?.storageNodeId &&
      existingFolder.storageNodeId !== input.nodeId
    ) {
      throw new StorageNodePinConflictException();
    }
    const node = this.resolveNode(input.nodeId);
    const nodeConfig = this.pool?.getNodeConfig?.(input.nodeId);
    if (
      nodeConfig?.quotaBytes &&
      Number(nodeConfig.quotaBytes) > 0 &&
      Number(nodeConfig.quotaBytes) - Number(nodeConfig.usedBytes) < totalBytes
    ) {
      throw new StorageNodeQuotaExceededException();
    }
    const ttl =
      input.expiresInSeconds ??
      (Number(this.config?.get('STORAGE_PRESIGN_UPLOAD_TTL_SECONDS') ?? 900) ||
        900);
    const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
    const urls = await Promise.all(
      input.items.map(async ({ key }) => ({
        key,
        url: await getSignedUrl(
          node.client,
          new PutObjectCommand({ Bucket: node.bucket, Key: key }),
          { expiresIn: ttl },
        ),
        expiresAt,
      })),
    );
    return { folderKey, nodeId: input.nodeId, expiresAt, urls };
  }

  async batchConfirmUpload(
    input: BatchConfirmUploadInput,
  ): Promise<BatchConfirmUploadResult> {
    const policy = this.keyPolicy ?? new StorageKeyValidationPolicy();
    const folderKey = policy.validateFolderKey(input.folderKey);
    const maxKeys =
      Number(this.config?.get('STORAGE_BATCH_CONFIRM_MAX_KEYS') ?? 5000) ||
      5000;
    const maxBytes =
      Number(
        this.config?.get('MAX_PRESIGNED_UPLOAD_BYTES') ??
          MAX_PRESIGNED_UPLOAD_BYTES,
      ) || MAX_PRESIGNED_UPLOAD_BYTES;
    if (
      !input.keys.length ||
      input.keys.length > maxKeys ||
      new Set(input.keys).size !== input.keys.length
    ) {
      throw new InvalidStorageInputException('Invalid batch confirmation keys');
    }
    for (const key of input.keys) {
      policy.assertKeyInFolder(key, folderKey);
    }
    const record = await this.storageRepo.findOne({
      where: { storageKey: folderKey },
    });
    if (!record?.storageNodeId)
      throw new StorageNodeNotFoundException(input.nodeId);
    if (record.storageNodeId !== input.nodeId)
      throw new StorageNodePinConflictException();
    const node = this.resolveNode(input.nodeId);
    const found = new Set<string>();
    let totalFolderBytes = 0;
    let token: string | undefined;
    do {
      const page = await node.client.send(
        new ListObjectsV2Command({
          Bucket: node.bucket,
          Prefix: folderKey,
          ContinuationToken: token,
        }),
      );
      for (const object of page.Contents ?? []) {
        if (object.Key) found.add(object.Key);
        if ((object.Size ?? 0) > maxBytes)
          throw new PayloadTooLargeException(
            'Uploaded object exceeds maximum allowed size',
          );
        totalFolderBytes += object.Size ?? 0;
      }
      if (page.IsTruncated && !page.NextContinuationToken)
        throw new Error('S3 pagination token missing');
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    const missingKeys = input.keys.filter((key) => !found.has(key));
    if (!missingKeys.length) {
      if (typeof this.storageRepo.createQueryBuilder === 'function') {
        await this.storageRepo
          .createQueryBuilder()
          .insert()
          .into(StorageObject)
          .values(
            StorageObject.create({
              storageKey: folderKey,
              originName: record.originName,
              bucket: node.bucket,
              contentType: record.contentType,
              size: totalFolderBytes,
              etag: record.etag,
              storageNodeId: input.nodeId,
              status: StorageObjectStatus.READY,
            }),
          )
          .orUpdate(
            ['size', 'status', 'bucket', 'storageNodeId'],
            ['storageKey'],
          )
          .execute();
      } else {
        record.size = String(totalFolderBytes);
        record.status = StorageObjectStatus.READY;
        await this.storageRepo.save(record);
      }
      if (this.nodeRepository) {
        const used = await this.nodeRepository.syncUsedBytes(input.nodeId);
        this.pool?.updateCachedUsedBytes(input.nodeId, used);
      }
    }
    return {
      folderKey,
      nodeId: input.nodeId,
      confirmed: !missingKeys.length,
      confirmedCount: input.keys.length - missingKeys.length,
      totalFolderBytes,
      missingKeys,
    };
  }

  async deleteFolderSubPrefixes(
    input: DeleteFolderSubPrefixesInput,
  ): Promise<DeleteFolderSubPrefixesResult> {
    const policy = this.keyPolicy ?? new StorageKeyValidationPolicy();
    const folderKey = policy.validateFolderKey(input.folderKey);
    if (!input.subPrefixes.length || input.subPrefixes.length > 50) {
      throw new InvalidStorageInputException('Invalid sub-prefixes');
    }
    const normalizedSubs = [
      ...new Set(
        input.subPrefixes.map((sub) => policy.normalizeRelativeSubPrefix(sub)),
      ),
    ];
    const record = await this.storageRepo.findOne({
      where: { storageKey: folderKey },
    });
    if (!record?.storageNodeId)
      throw new StorageNodeNotFoundException(input.nodeId);
    if (record.storageNodeId !== input.nodeId)
      throw new StorageNodePinConflictException();
    const node = this.resolveNode(input.nodeId);
    const prefixes = normalizedSubs.map((sub) => folderKey + sub);
    let deletedCount = 0;
    for (const prefix of prefixes) {
      let token: string | undefined;
      do {
        const page = await node.client.send(
          new ListObjectsV2Command({
            Bucket: node.bucket,
            Prefix: prefix,
            ContinuationToken: token,
          }),
        );
        const keys = (page.Contents ?? []).flatMap((object) =>
          object.Key ? [object.Key] : [],
        );
        for (let i = 0; i < keys.length; i += 1000) {
          const result = await node.client.send(
            new DeleteObjectsCommand({
              Bucket: node.bucket,
              Delete: {
                Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })),
                Quiet: true,
              },
            }),
          );
          if (result.Errors?.length)
            throw new Error(
              `Failed to delete ${result.Errors.length} generated artifacts`,
            );
          deletedCount += Math.min(
            keys.slice(i, i + 1000).length,
            result.Deleted?.length ?? keys.slice(i, i + 1000).length,
          );
        }
        if (page.IsTruncated && !page.NextContinuationToken)
          throw new Error('S3 pagination token missing');
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    }
    let remainingFolderBytes = 0;
    let token: string | undefined;
    do {
      const page = await node.client.send(
        new ListObjectsV2Command({
          Bucket: node.bucket,
          Prefix: folderKey,
          ContinuationToken: token,
        }),
      );
      for (const object of page.Contents ?? [])
        remainingFolderBytes += object.Size ?? 0;
      if (page.IsTruncated && !page.NextContinuationToken)
        throw new Error('S3 pagination token missing');
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    record.size = String(remainingFolderBytes);
    await this.storageRepo.save(record);
    if (this.nodeRepository) {
      const used = await this.nodeRepository.syncUsedBytes(input.nodeId);
      this.pool?.updateCachedUsedBytes(input.nodeId, used);
    }
    return {
      folderKey,
      nodeId: input.nodeId,
      deletedCount,
      remainingFolderBytes,
    };
  }

  async getPresignedUploadUrl(
    storageId: string,
    options?: StoragePresignedUrlOptions,
  ): Promise<StoragePresignedUploadResult> {
    const rawFolderKey = options?.folderKey;
    const folderKey = rawFolderKey
      ? (() => {
          const policy = this.keyPolicy ?? new StorageKeyValidationPolicy();
          const normalizedFolder = policy.validateFolderKey(rawFolderKey);
          policy.assertKeyInFolder(storageId, normalizedFolder);
          return normalizedFolder;
        })()
      : undefined;
    if (
      options?.contentLength !== undefined &&
      (options.contentLength < 0 ||
        options.contentLength > MAX_PRESIGNED_UPLOAD_BYTES)
    )
      throw new PayloadTooLargeException('Upload exceeds maximum allowed size');
    const existingFolder = folderKey
      ? await this.storageRepo.findOne({ where: { storageKey: folderKey } })
      : null;
    if (
      existingFolder?.storageNodeId &&
      options?.nodeId &&
      existingFolder.storageNodeId !== options.nodeId
    )
      throw new StorageNodePinConflictException();
    let node: { client: S3Client; bucket: string; nodeId: string };
    try {
      const pinned = existingFolder?.storageNodeId ?? options?.nodeId;
      if (pinned) node = this.resolveNode(pinned);
      else if (this.pool && folderKey) {
        const config = this.pool.selectNodeForSize(options?.contentLength ?? 0);
        node = {
          client: this.pool.getClientForNode(config.nodeId),
          bucket: config.bucket,
          nodeId: config.nodeId,
        };
      } else node = this.resolveNode();
    } catch (error) {
      if (error instanceof InvalidStorageInputException) throw error;
      if (existingFolder?.storageNodeId || options?.nodeId)
        throw new StorageNodeUnreachableException();
      throw new HttpException(
        'No active storage node available to accept upload',
        HttpStatus.INSUFFICIENT_STORAGE,
      );
    }

    if (folderKey) {
      const candidate = StorageObject.create({
        storageKey: folderKey,
        bucket: node.bucket,
        originName: options?.originalName,
        contentType: options?.contentType,
        storageNodeId: node.nodeId || null,
        status: StorageObjectStatus.PENDING,
      });
      await this.storageRepo
        .createQueryBuilder()
        .insert()
        .into(StorageObject)
        .values(candidate)
        .orIgnore()
        .execute();
      const winner = await this.storageRepo.findOne({
        where: { storageKey: folderKey },
      });
      if (!winner?.storageNodeId) throw new StorageNodeNotFoundException('');
      if (options?.nodeId && options.nodeId !== winner.storageNodeId)
        throw new StorageNodePinConflictException();
      node = this.resolveNode(winner.storageNodeId);
    }

    const command = new PutObjectCommand({
      Bucket: node.bucket,
      Key: storageId,
      ContentType: options?.contentType,
    });

    const url = await getSignedUrl(node.client, command, {
      expiresIn: options?.expiresIn ?? 3600,
    });

    const existing = folderKey
      ? null
      : await this.storageRepo.findOne({
          where: { storageKey: storageId },
        });

    if (folderKey) {
      // Folder pin is inserted atomically above and must never be overwritten.
    } else if (existing) {
      existing.originName = options?.originalName ?? existing.originName ?? '';
      existing.bucket = node.bucket;
      existing.contentType =
        options?.contentType ??
        existing.contentType ??
        'application/octet-stream';
      if (options?.contentLength !== undefined) {
        existing.size = String(options.contentLength);
      }
      existing.etag = undefined;
      existing.storageNodeId = node.nodeId || null;
      existing.status = StorageObjectStatus.PENDING;
      await this.storageRepo.save(existing);
    } else {
      const record = StorageObject.create({
        storageKey: folderKey ?? storageId,
        originName: options?.originalName,
        bucket: node.bucket,
        contentType: options?.contentType,
        size: options?.contentLength,
        storageNodeId: node.nodeId || null,
        status: StorageObjectStatus.PENDING,
      });
      await this.storageRepo.save(record);
    }

    return {
      storageId,
      key: storageId,
      url,
      ...(node.nodeId ? { nodeId: node.nodeId } : {}),
      options,
    };
  }
}

import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateStorageNodeReq,
  StorageNodeListQueryReq,
  UpdateStorageNodeReq,
} from '../../dtos/req.dto';
import {
  StorageNodeHealthRes,
  StorageNodeListRes,
  StorageNodeRes,
} from '../../dtos/res.dto';
import {
  InvalidStorageInputException,
  StorageNodeIdExistsException,
  StorageNodeNotFoundException,
  StorageNodeUnreachableException,
} from '../../domain/exceptions';
import { StorageNode } from '../../domain/entities/storage-node.entity';
import {
  StoragePoolManagerPort,
  STORAGE_POOL_MANAGER,
} from '../ports/storage-pool-manager.port';
import { StorageNodeAdminService as StorageNodeAdminServicePort } from '../ports/storage-node-admin.port';
import { StorageNodeDeletionPolicy } from '../policies/storage-node-deletion.policy';
import {
  STORAGE_NODE_REPOSITORY,
  StorageNodeRepository,
} from '../../domain/repositories/storage-node.repository.interface';
import {
  S3_BUCKET_PROBE,
  S3BucketProbe,
} from '../ports/s3-bucket-probe.interface';
import { isUniqueViolation } from '../../../../../common/utils/db-error.util';
import {
  toSafeInteger,
  validateSafeInteger,
} from '../../../../../common/utils/number.util';
import { validateEndpoint } from '../../../../../common/utils/url.util';

const toStorageInt = (
  value: string | number | null | undefined,
  field: string,
): number =>
  toSafeInteger(
    value ?? 0,
    field,
    (msg) => new InvalidStorageInputException(msg),
  );

@Injectable()
export class StorageNodeAdminService implements StorageNodeAdminServicePort {
  constructor(
    @Inject(STORAGE_NODE_REPOSITORY)
    private readonly nodes: StorageNodeRepository,
    @Inject(S3_BUCKET_PROBE)
    private readonly probe: S3BucketProbe,
    @Inject(STORAGE_POOL_MANAGER)
    private readonly pool: StoragePoolManagerPort,
    private readonly deletionPolicy: StorageNodeDeletionPolicy,
    @Optional() private readonly config?: ConfigService,
  ) {}

  async list(query: StorageNodeListQueryReq = {}): Promise<StorageNodeListRes> {
    let dbNodes = await this.nodes.findAll();
    if (query.status) {
      const healthy = query.status === 'healthy';
      dbNodes = dbNodes.filter((node) => node.isHealthy === healthy);
    }
    const nodes = dbNodes.map((node) =>
      StorageNodeRes.of(
        node.nodeId,
        node.name,
        node.endpoint,
        node.region,
        node.bucket,
        toStorageInt(node.quotaBytes, 'quotaBytes'),
        toStorageInt(node.usedBytes, 'usedBytes'),
        node.isActive,
        node.isHealthy,
        node.createdAt ?? new Date(0),
      ),
    );
    return StorageNodeListRes.of(nodes.length, nodes);
  }

  async create(input: CreateStorageNodeReq): Promise<StorageNodeRes> {
    this.assertValidEndpoint(input.endpoint);
    validateSafeInteger(
      input.quotaBytes,
      'quotaBytes',
      (msg) => new InvalidStorageInputException(msg),
    );

    if (await this.nodes.findById(input.id)) {
      throw new StorageNodeIdExistsException();
    }

    const candidate: StorageNode = {
      nodeId: input.id,
      name: input.name,
      endpoint: input.endpoint,
      region: input.region,
      bucket: input.bucket,
      forcePathStyle: input.forcePathStyle,
      accessKeyId: input.accessKeyId,
      secretAccessKey: input.secretAccessKey,
      quotaBytes: String(input.quotaBytes),
      usedBytes: '0',
      isActive: input.isActive,
      isHealthy: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await this.probeCandidate(candidate);
    candidate.isHealthy = true;
    let created: StorageNode;
    try {
      created = await this.nodes.save(candidate);
    } catch (error) {
      if (isUniqueViolation(error)) throw new StorageNodeIdExistsException();
      throw error;
    }
    if (created.isActive) await this.pool.loadNode(created);
    return StorageNodeRes.of(
      created.nodeId,
      created.name,
      created.endpoint,
      created.region,
      created.bucket,
      toStorageInt(created.quotaBytes, 'quotaBytes'),
      toStorageInt(created.usedBytes, 'usedBytes'),
      created.isActive,
      created.isHealthy,
      created.createdAt ?? new Date(0),
    );
  }

  async update(
    id: string,
    input: UpdateStorageNodeReq,
  ): Promise<StorageNodeRes> {
    if (!Object.keys(input).length)
      throw new InvalidStorageInputException(
        'At least one field must be supplied.',
      );
    const current = await this.findNode(id);
    if (input.endpoint !== undefined) this.assertValidEndpoint(input.endpoint);
    if (input.quotaBytes !== undefined)
      validateSafeInteger(
        input.quotaBytes,
        'quotaBytes',
        (msg) => new InvalidStorageInputException(msg),
      );
    const connectionChanged = [
      'endpoint',
      'region',
      'bucket',
      'forcePathStyle',
      'accessKeyId',
      'secretAccessKey',
    ].some((key) => input[key as keyof UpdateStorageNodeReq] !== undefined);
    const candidate = {
      ...current,
      ...input,
      quotaBytes:
        input.quotaBytes === undefined
          ? current.quotaBytes
          : String(input.quotaBytes),
    };
    if (connectionChanged) await this.probeCandidate(candidate);
    const updatePayload =
      connectionChanged && !current.isHealthy
        ? { ...input, isHealthy: true }
        : input;
    const updated = await this.nodes.update(id, updatePayload);
    if (!updated) throw new StorageNodeNotFoundException(id);
    if (!updated.isActive) await this.pool.removeNode(id);
    else if (connectionChanged || input.isActive === true)
      await this.pool.refreshNode(updated);
    return StorageNodeRes.of(
      updated.nodeId,
      updated.name,
      updated.endpoint,
      updated.region,
      updated.bucket,
      toStorageInt(updated.quotaBytes, 'quotaBytes'),
      toStorageInt(updated.usedBytes, 'usedBytes'),
      updated.isActive,
      updated.isHealthy,
      updated.createdAt ?? new Date(0),
    );
  }

  async remove(id: string): Promise<void> {
    const current = await this.findNode(id);
    const readyCount = await this.nodes.countReadyByNodeId(id);
    this.deletionPolicy.assertDeletable(
      toStorageInt(current.usedBytes, 'usedBytes'),
      readyCount,
    );
    await this.nodes.delete(id);
    await this.pool.removeNode(id);
  }

  async healthCheck(id: string): Promise<StorageNodeHealthRes> {
    const current = await this.findNode(id);
    let healthy = true;
    try {
      await this.probeCandidate(current);
    } catch {
      healthy = false;
    }
    const updated = await this.nodes.update(id, { isHealthy: healthy });
    if (!updated) throw new StorageNodeNotFoundException(id);
    if (healthy && updated.isActive) await this.pool.refreshNode(updated);
    else if (!healthy || !updated.isActive) await this.pool.removeNode(id);
    return StorageNodeHealthRes.of(id, healthy, new Date());
  }

  private async findNode(id: string): Promise<StorageNode> {
    const node = await this.nodes.findById(id);
    if (!node) {
      throw new StorageNodeNotFoundException(id);
    }
    return node;
  }

  private async probeCandidate(node: StorageNode): Promise<void> {
    this.assertValidEndpoint(node.endpoint);
    try {
      const passed = await this.probe.headBucket(node);
      if (!passed) throw new Error('Bucket probe failed');
    } catch (error) {
      if (error instanceof InvalidStorageInputException) throw error;
      throw new StorageNodeUnreachableException(
        `Storage node bucket '${node.bucket}' at '${node.endpoint}' is unreachable.`,
      );
    }
  }

  private assertValidEndpoint(endpoint: string): void {
    validateEndpoint(endpoint, {
      blockLoopback:
        this.config?.get<string>('STORAGE_BLOCK_LOOPBACK_ENDPOINTS') === 'true',
      errorFactory: (msg) => new InvalidStorageInputException(msg),
    });
  }
}

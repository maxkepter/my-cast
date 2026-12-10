import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { S3Client } from '@aws-sdk/client-s3';
import { Repository } from 'typeorm';
import { StorageNode } from '../../domain/entities/storage-node.entity';
import { StoragePoolEntry } from '../types/storage-pool.type';
import { StoragePoolManagerPort } from '../ports/storage-pool-manager.port';
import {
  StorageNodeNotFoundException,
  StorageNodeUnreachableException,
  StorageNodeQuotaExceededException,
} from '../../domain/exceptions';

@Injectable()
export class StoragePoolManager
  implements OnModuleInit, StoragePoolManagerPort
{
  private readonly nodes = new Map<string, StoragePoolEntry>();
  private roundRobinCursor = 0;

  constructor(
    @InjectRepository(StorageNode)
    private readonly nodeRepository: Repository<StorageNode>,
  ) {}

  async onModuleInit(): Promise<void> {
    const activeNodes = await this.nodeRepository.find({
      where: { isActive: true },
    });
    for (const node of activeNodes) {
      await this.loadNode(node);
    }
  }

  async loadNode(node: StorageNode): Promise<void> {
    if (!node.isActive) {
      this.removeNode(node.nodeId);
      return;
    }
    const client = this.createClient(node, node.endpoint);
    const publicEndpoint = node.publicUrl?.trim() || node.endpoint;
    const publicClient = this.createClient(node, publicEndpoint);
    const previous = this.nodes.get(node.nodeId);
    this.nodes.set(node.nodeId, {
      client,
      publicClient,
      config: node,
      isHealthy: node.isHealthy,
    });
    previous?.client.destroy();
    previous?.publicClient.destroy();
  }

  async refreshNode(node: StorageNode): Promise<void> {
    await this.loadNode(node);
  }

  removeNode(nodeId: string): void {
    const entry = this.nodes.get(nodeId);
    entry?.client.destroy();
    entry?.publicClient.destroy();
    this.nodes.delete(nodeId);
  }

  getClientForNode(nodeId: string): S3Client {
    const entry = this.nodes.get(nodeId);
    if (!entry || !entry.isHealthy || !entry.config.isActive)
      throw new Error(`No healthy active storage client for node ${nodeId}`);
    return entry.client;
  }

  getPublicClientForNode(nodeId: string): S3Client {
    const entry = this.nodes.get(nodeId);
    if (!entry || !entry.isHealthy || !entry.config.isActive)
      throw new Error(`No healthy active storage client for node ${nodeId}`);
    return entry.publicClient;
  }

  selectNode(): StorageNode {
    const healthy = this.getHealthyClients();
    if (healthy.length === 0)
      throw new Error('No healthy active storage nodes are available');
    const entry = healthy[this.roundRobinCursor % healthy.length];
    this.roundRobinCursor = (this.roundRobinCursor + 1) % healthy.length;
    return entry.config;
  }

  getNodeConfig(nodeId: string): StorageNode {
    const entry = this.nodes.get(nodeId);
    if (!entry || !entry.config.isActive)
      throw new StorageNodeNotFoundException(nodeId);
    if (!entry.isHealthy)
      throw new StorageNodeUnreachableException(
        `Storage node '${nodeId}' is unhealthy.`,
      );
    return entry.config;
  }

  selectNodeForSize(requiredBytes = 0): StorageNode {
    const eligible = this.getHealthyClients().filter(({ config }) => {
      const quota = Number(config.quotaBytes ?? 0);
      const used = Number(config.usedBytes ?? 0);
      return quota === 0 || quota - used >= requiredBytes;
    });
    if (!eligible.length) throw new StorageNodeQuotaExceededException();
    const entry = eligible[this.roundRobinCursor % eligible.length];
    this.roundRobinCursor = (this.roundRobinCursor + 1) % eligible.length;
    return entry.config;
  }

  updateCachedUsedBytes(nodeId: string, usedBytes: number): void {
    const entry = this.nodes.get(nodeId);
    if (entry) entry.config.usedBytes = String(usedBytes);
  }

  getHealthyClients(): Array<{
    nodeId: string;
    client: S3Client;
    config: StorageNode;
  }> {
    return [...this.nodes.entries()]
      .filter(([, entry]) => entry.isHealthy && entry.config.isActive)
      .map(([nodeId, entry]) => ({
        nodeId,
        client: entry.client,
        config: entry.config,
      }));
  }

  private createClient(
    config: StorageNode,
    endpoint = config.endpoint,
  ): S3Client {
    return new S3Client({
      endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }
}

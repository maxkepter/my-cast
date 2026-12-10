import { describe, expect, it, vi } from 'vitest';
import { StoragePoolManager } from './storage-pool-manager';
import { StorageNode } from '../../domain/entities/storage-node.entity';

const node = (
  nodeId: string,
  quotaBytes: string,
  usedBytes: string,
  overrides: Partial<StorageNode> = {},
): StorageNode =>
  Object.assign(new StorageNode(), {
    nodeId,
    endpoint: 'http://minio-internal:9000',
    region: 'us-east-1',
    bucket: 'my-cast',
    forcePathStyle: true,
    accessKeyId: 'minioadmin',
    secretAccessKey: 'minioadmin',
    isActive: true,
    isHealthy: true,
    quotaBytes,
    usedBytes,
    ...overrides,
  });

describe('StoragePoolManager', () => {
  it('selects only healthy nodes with enough quota and updates cached used bytes', async () => {
    const manager = new StoragePoolManager({
      find: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(manager as never, 'createClient').mockImplementation(() => ({
      destroy: vi.fn(),
    }));
    await manager.loadNode(node('one', '100', '80'));
    await manager.loadNode(node('two', '100', '10'));
    expect(manager.selectNodeForSize(50).nodeId).toBe('two');
    manager.updateCachedUsedBytes('two', 90);
    expect(manager.selectNodeForSize(20).nodeId).toBe('one');
    manager.updateCachedUsedBytes('one', 100);
    expect(() => manager.selectNodeForSize(20)).toThrow();
    expect(() => manager.getNodeConfig('missing')).toThrow();
  });

  it('creates separate internal and public S3Clients using publicUrl or endpoint fallback', async () => {
    const manager = new StoragePoolManager({
      find: vi.fn().mockResolvedValue([]),
    } as never);

    await manager.loadNode(
      node('node-pub', '0', '0', {
        endpoint: 'http://minio-1:9000',
        publicUrl: '  https://cdn.example.com:9443  ',
      }),
    );
    await manager.loadNode(
      node('node-fallback', '0', '0', {
        endpoint: 'http://minio-2:9000',
        publicUrl: '   ',
      }),
    );

    const internalEndpoint = await manager
      .getClientForNode('node-pub')
      .config.endpoint!();
    const publicEndpoint = await manager
      .getPublicClientForNode('node-pub')
      .config.endpoint!();
    const fallbackPublicEndpoint = await manager
      .getPublicClientForNode('node-fallback')
      .config.endpoint!();

    expect(internalEndpoint.hostname).toBe('minio-1');
    expect(internalEndpoint.port).toBe(9000);
    expect(publicEndpoint.protocol).toBe('https:');
    expect(publicEndpoint.hostname).toBe('cdn.example.com');
    expect(publicEndpoint.port).toBe(9443);
    expect(fallbackPublicEndpoint.hostname).toBe('minio-2');
    expect(fallbackPublicEndpoint.port).toBe(9000);

    manager.removeNode('node-pub');
    manager.removeNode('node-fallback');
  });

  it('destroys both client and publicClient on refreshNode and removeNode and rejects unhealthy nodes', async () => {
    const manager = new StoragePoolManager({
      find: vi.fn().mockResolvedValue([]),
    } as never);
    const createdClients: Array<{ destroy: ReturnType<typeof vi.fn> }> = [];
    vi.spyOn(manager as never, 'createClient').mockImplementation(() => {
      const client = { destroy: vi.fn() };
      createdClients.push(client);
      return client;
    });

    await manager.loadNode(
      node('node-1', '0', '0', {
        endpoint: 'http://minio-1:9000',
        publicUrl: 'http://localhost:9000',
      }),
    );
    expect(createdClients).toHaveLength(2);
    const [firstInternal, firstPublic] = createdClients;

    await manager.refreshNode(
      node('node-1', '0', '0', {
        endpoint: 'http://minio-1:9000',
        publicUrl: 'http://localhost:9001',
      }),
    );
    expect(firstInternal.destroy).toHaveBeenCalledTimes(1);
    expect(firstPublic.destroy).toHaveBeenCalledTimes(1);
    expect(createdClients).toHaveLength(4);
    const [, , secondInternal, secondPublic] = createdClients;

    manager.removeNode('node-1');
    expect(secondInternal.destroy).toHaveBeenCalledTimes(1);
    expect(secondPublic.destroy).toHaveBeenCalledTimes(1);
    expect(() => manager.getPublicClientForNode('node-1')).toThrow();

    await manager.loadNode(
      node('unhealthy', '0', '0', { isHealthy: false }),
    );
    expect(() => manager.getPublicClientForNode('unhealthy')).toThrow();
  });
});

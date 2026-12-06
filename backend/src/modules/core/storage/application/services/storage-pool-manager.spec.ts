import { describe, expect, it, vi } from 'vitest';
import { StoragePoolManager } from './storage-pool-manager';
import { StorageNode } from '../../domain/entities/storage-node.entity';

const node = (
  nodeId: string,
  quotaBytes: string,
  usedBytes: string,
): StorageNode =>
  Object.assign(new StorageNode(), {
    nodeId,
    isActive: true,
    isHealthy: true,
    quotaBytes,
    usedBytes,
  });

describe('StoragePoolManager quota-aware selection', () => {
  it('selects only healthy nodes with enough quota and updates cached used bytes', async () => {
    const manager = new StoragePoolManager({
      find: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(manager as never, 'createClient').mockReturnValue({
      destroy: vi.fn(),
    } as never);
    await manager.loadNode(node('one', '100', '80'));
    await manager.loadNode(node('two', '100', '10'));
    expect(manager.selectNodeForSize(50).nodeId).toBe('two');
    manager.updateCachedUsedBytes('two', 90);
    expect(manager.selectNodeForSize(20).nodeId).toBe('one');
    manager.updateCachedUsedBytes('one', 100);
    expect(() => manager.selectNodeForSize(20)).toThrow();
    expect(() => manager.getNodeConfig('missing')).toThrow();
  });
});

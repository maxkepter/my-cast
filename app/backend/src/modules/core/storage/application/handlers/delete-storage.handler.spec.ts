import { describe, expect, it, vi } from 'vitest';
import { DeleteStorageHandler } from './delete-storage.handler';
import { DeleteStorageEvent } from '../../domain/events/delete-storage.event';
import { StorageContract } from '../../contracts/storage.contract';

describe('DeleteStorageHandler', () => {
  it('attempts all keys and throws after partial failure', async () => {
    const remove = vi
      .fn()
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce(undefined);
    const handler = new DeleteStorageHandler({
      delete: remove,
    } as unknown as StorageContract);
    await expect(
      handler.handle(new DeleteStorageEvent(['first', 'second'])),
    ).rejects.toThrow(AggregateError);
    expect(remove).toHaveBeenCalledTimes(2);
  });
  it('accepts empty and successful deletion', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const handler = new DeleteStorageHandler({
      delete: remove,
    } as unknown as StorageContract);
    await expect(
      handler.handle(new DeleteStorageEvent([])),
    ).resolves.toBeUndefined();
    await expect(
      handler.handle(new DeleteStorageEvent(['first'])),
    ).resolves.toBeUndefined();
  });
});

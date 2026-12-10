import { describe, expect, it, vi } from 'vitest';
import type { StorageContract } from '../../../../core/storage/contracts/storage.contract';
import { Video } from '../../domain/entities/video.entity';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';
import { VideoAssetUrlService } from './video-asset-url.service';

describe('VideoAssetUrlService', () => {
  const createStorageMock = (): StorageContract =>
    ({
      getPublicPresignedDownloadUrl: vi.fn(async (key: string) => ({
        storageId: 'storage-1',
        key,
        url: `https://cdn.example/${key}`,
      })),
    }) as unknown as StorageContract;

  it('presignPublicAsset returns empty string for empty input and passes through http URLs', async () => {
    const storage = createStorageMock();
    const service = new VideoAssetUrlService(storage);

    expect(await service.presignPublicAsset('')).toBe('');
    expect(await service.presignPublicAsset(null)).toBe('');
    expect(
      await service.presignPublicAsset('https://cdn.example/thumb.jpg'),
    ).toBe('https://cdn.example/thumb.jpg');
    expect(storage.getPublicPresignedDownloadUrl).not.toHaveBeenCalled();
  });

  it('presignPublicAsset presigns storage keys and returns fallback on error', async () => {
    const storage = createStorageMock();
    const service = new VideoAssetUrlService(storage);

    expect(
      await service.presignPublicAsset('videos/v1/thumb.jpg', {
        expiresIn: 600,
      }),
    ).toBe('https://cdn.example/videos/v1/thumb.jpg');
    expect(storage.getPublicPresignedDownloadUrl).toHaveBeenCalledWith(
      'videos/v1/thumb.jpg',
      600,
    );

    vi.mocked(storage.getPublicPresignedDownloadUrl).mockRejectedValueOnce(
      new Error('storage unavailable'),
    );
    expect(
      await service.presignPublicAsset('videos/v1/broken.jpg', {
        fallback: 'videos/v1/broken.jpg',
      }),
    ).toBe('videos/v1/broken.jpg');
  });

  it('batchPresignThumbnails deduplicates keys and maps them', async () => {
    const storage = createStorageMock();
    const service = new VideoAssetUrlService(storage);

    const map = await service.batchPresignThumbnails([
      'videos/v1/t.jpg',
      'videos/v1/t.jpg',
      '',
      'https://cdn.example/ext.jpg',
    ]);

    expect(map.get('videos/v1/t.jpg')).toBe(
      'https://cdn.example/videos/v1/t.jpg',
    );
    expect(map.get('https://cdn.example/ext.jpg')).toBe(
      'https://cdn.example/ext.jpg',
    );
    expect(storage.getPublicPresignedDownloadUrl).toHaveBeenCalledTimes(1);
  });

  it('mapVideosWithPresignedThumbnails maps Video entities to SearchVideoCandidateRes', async () => {
    const storage = createStorageMock();
    const service = new VideoAssetUrlService(storage);

    const video = {
      videoId: 'v1',
      authorId: 'u1',
      title: 'Title',
      description: 'Desc',
      thumbnail: 'videos/v1/thumb.jpg',
      views: 10,
      likesCount: 2,
      sharesCount: 1,
      processingMetadata: { duration: 120 },
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    } as unknown as Video;

    const results = await service.mapVideosWithPresignedThumbnails([video]);
    expect(results).toHaveLength(1);
    expect(results[0].thumbnailUrl).toBe(
      'https://cdn.example/videos/v1/thumb.jpg',
    );
    expect(results[0].durationSeconds).toBe(120);
  });

  it('extractStorageFolder derives folder from videoFile or falls back to storagePrefix', () => {
    const service = new VideoAssetUrlService();
    const videoId = '11111111-1111-4111-8111-111111111111';
    const keys = VideoStorageKeys.for(videoId);

    expect(service.extractStorageFolder({ videoFile: '' } as Video, keys)).toBe(
      keys.storagePrefix,
    );
    expect(
      service.extractStorageFolder(
        { videoFile: `videos/${videoId}/source.mp4` } as Video,
        keys,
      ),
    ).toBe(`videos/${videoId}`);
  });
});

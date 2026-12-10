import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { STORAGE_CONTRACT, StorageContract } from '../../../../core/storage';
import { SearchVideoCandidateRes } from '../../contracts/video-search.contract';
import { Video } from '../../domain/entities/video.entity';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';

@Injectable()
export class VideoAssetUrlService {
  private readonly logger = new Logger(VideoAssetUrlService.name);

  constructor(
    @Optional()
    @Inject(STORAGE_CONTRACT)
    private readonly storage?: StorageContract,
  ) {}

  async presignPublicAsset(
    keyOrUrl?: string | null,
    options?: { expiresIn?: number; fallback?: string },
  ): Promise<string> {
    if (!keyOrUrl) {
      return '';
    }
    if (/^https?:\/\//i.test(keyOrUrl) || !this.storage) {
      return keyOrUrl;
    }
    try {
      const presigned = await this.storage.getPublicPresignedDownloadUrl(
        keyOrUrl,
        options?.expiresIn,
      );
      return presigned.url;
    } catch (error) {
      this.logger.warn(
        `Failed to presign public asset key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return options?.fallback ?? '';
    }
  }

  async batchPresignThumbnails(
    keysOrUrls: string[],
    expiresIn?: number,
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const uniqueKeys = Array.from(new Set(keysOrUrls.filter(Boolean)));
    if (uniqueKeys.length === 0) {
      return result;
    }

    await Promise.all(
      uniqueKeys.map(async (keyOrUrl) => {
        const resolved = await this.presignPublicAsset(keyOrUrl, { expiresIn });
        result.set(keyOrUrl, resolved);
      }),
    );

    return result;
  }

  async mapVideosWithPresignedThumbnails(
    videos: Video[],
  ): Promise<SearchVideoCandidateRes[]> {
    if (videos.length === 0) {
      return [];
    }

    const rawKeys = videos.map(
      (video) =>
        video.thumbnail || video.processingMetadata?.thumbnailKey || '',
    );
    const presignedMap = await this.batchPresignThumbnails(rawKeys);

    return videos.map((video, index) => {
      const rawKey = rawKeys[index] ?? '';
      const thumbnailUrl = rawKey ? (presignedMap.get(rawKey) ?? '') : '';
      return SearchVideoCandidateRes.of(video, thumbnailUrl);
    });
  }

  extractStorageFolder(video: Video, videoKeys: VideoStorageKeys): string {
    if (!video.videoFile) {
      return videoKeys.storagePrefix;
    }
    const lastSlash = video.videoFile.lastIndexOf('/');
    return lastSlash > 0
      ? video.videoFile.slice(0, lastSlash)
      : videoKeys.storagePrefix;
  }
}

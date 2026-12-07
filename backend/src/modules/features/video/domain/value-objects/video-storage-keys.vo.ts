import { BadRequestException } from '@nestjs/common';
import { ValueObject } from '../../../../../common/domain/value-object';

const RFC_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FILE_EXTENSION_REGEX = /^\.[a-z0-9]+$/i;

export class VideoStorageKeys implements ValueObject<VideoStorageKeys> {
  static readonly TRANSCODE_ARTIFACT_SUBPREFIXES = [
    'hls/',
    'storyboard/',
    'previews/',
    'thumbnails/',
  ] as const;

  private constructor(private readonly videoId: string) {}

  static for(videoId: string): VideoStorageKeys {
    const trimmed = typeof videoId === 'string' ? videoId.trim() : '';
    if (!RFC_UUID_REGEX.test(trimmed)) {
      throw new BadRequestException(
        'Invalid videoId: expected a valid RFC UUID',
      );
    }
    return new VideoStorageKeys(trimmed);
  }

  get storagePrefix(): string {
    return `videos/${this.videoId}`;
  }

  get folderKey(): string {
    return `videos/${this.videoId}/`;
  }

  sourceVideoKey(ext: string): string {
    const normalizedExt = this.normalizeExtension(ext);
    return `videos/${this.videoId}/video${normalizedExt}`;
  }

  userThumbnailKey(ext: string): string {
    const normalizedExt = this.normalizeExtension(ext);
    return `videos/${this.videoId}/thumbnail${normalizedExt}`;
  }

  equals(vo?: ValueObject<VideoStorageKeys>): boolean {
    if (!vo || !(vo instanceof VideoStorageKeys)) {
      return false;
    }
    return this.videoId.toLowerCase() === vo.videoId.toLowerCase();
  }

  private normalizeExtension(ext: string): string {
    const trimmed = typeof ext === 'string' ? ext.trim() : '';
    if (!FILE_EXTENSION_REGEX.test(trimmed)) {
      throw new BadRequestException(
        'Invalid file extension: expected leading dot and alphanumeric characters',
      );
    }
    return trimmed;
  }
}

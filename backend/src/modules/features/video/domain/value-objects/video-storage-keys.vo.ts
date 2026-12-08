import { BadRequestException } from '@nestjs/common';
import { ValueObject } from '../../../../../common/domain/value-object';

const RFC_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const FILE_EXTENSION_REGEX = /^\.[a-z0-9]+$/i;
const RENDITION_REGEX = /^[a-zA-Z0-9_-]{1,32}$/;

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

  masterPlaylistKey(): string {
    return `videos/${this.videoId}/hls/master.m3u8`;
  }

  storyboardVttKey(): string {
    return `videos/${this.videoId}/storyboard/storyboard.vtt`;
  }

  renditionPlaylistKey(rendition: string): string {
    const safeRendition = this.normalizeRendition(rendition);
    return `videos/${this.videoId}/hls/${safeRendition}/playlist.m3u8`;
  }

  resolveHlsSegmentKey(rendition: string, uri: string): string {
    const safeRendition = this.normalizeRendition(rendition);
    const safeUri = this.normalizeRelativeAssetPath(uri, 'HLS segment URI');
    return `videos/${this.videoId}/hls/${safeRendition}/${safeUri}`;
  }

  resolveStoryboardSpriteKey(fileName: string): string {
    const safeFile = this.normalizeRelativeAssetPath(
      fileName,
      'Storyboard sprite fileName',
    );
    return `videos/${this.videoId}/storyboard/${safeFile}`;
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

  private normalizeRendition(rendition: string): string {
    const trimmed = typeof rendition === 'string' ? rendition.trim() : '';
    if (!RENDITION_REGEX.test(trimmed)) {
      throw new BadRequestException(
        'Invalid HLS rendition: expected alphanumeric, underscore, or hyphen',
      );
    }
    return trimmed;
  }

  private normalizeRelativeAssetPath(rawPath: string, label: string): string {
    const trimmed = typeof rawPath === 'string' ? rawPath.trim() : '';
    if (
      !trimmed ||
      trimmed.startsWith('/') ||
      trimmed.includes('\\') ||
      trimmed.includes('\0') ||
      trimmed.includes('://') ||
      trimmed.includes('?') ||
      trimmed.includes('#')
    ) {
      throw new BadRequestException(`Invalid ${label}: unsafe path`);
    }

    const withoutDotSlash = trimmed.startsWith('./')
      ? trimmed.slice(2)
      : trimmed;
    const segments = withoutDotSlash.split('/');
    if (
      segments.some(
        (seg) => seg === '' || seg === '.' || seg === '..' || /\s/.test(seg),
      )
    ) {
      throw new BadRequestException(
        `Invalid ${label}: path traversal or empty segment detected`,
      );
    }

    return segments.join('/');
  }
}

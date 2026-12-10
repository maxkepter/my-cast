import { basename, extname, relative } from 'node:path';
import { type StorageBatchUploadFileItem } from '../../../storage';
import { VideoProcessErrorCode } from '../enums/video-process-error-code.enum';
import { VideoProcessException } from '../exceptions/video-process.exception';
import { VideoAssetKeys } from './video-asset-keys.vo';

const CONTENT_TYPES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.vtt': 'text/vtt',
  '.mp4': 'video/mp4',
};

const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const MANIFEST_CACHE_CONTROL = 'public, max-age=3600';

const IMMUTABLE_EXTENSIONS = new Set([
  '.ts',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.mp4',
]);

export interface ArtifactPlanInput {
  readonly keys: VideoAssetKeys;
  readonly hlsDir: string;
  readonly hlsFiles: readonly string[];
  readonly generatedThumbnailPath?: string;
  readonly storyboard: {
    readonly vttPath: string;
    readonly spritePaths: readonly string[];
  };
  readonly previewLocalPath: string;
  readonly statFile: (path: string) => Promise<{ size: number }>;
}

export interface VideoArtifactUploadPlan {
  readonly parallelItems: StorageBatchUploadFileItem[];
  readonly finalSequentialItems: StorageBatchUploadFileItem[];
  readonly storyboardVttKey: string;
  readonly storyboardSpriteKeys: string[];
}

/**
 * Partitions transcoded video artifacts into parallel batch items and
 * final sequential items (master.m3u8 last) with Content-Type and Cache-Control policies.
 */
export class VideoArtifactUploadPlanner {
  static contentTypeFor(filePath: string): string {
    const ext = extname(filePath).toLowerCase();
    return CONTENT_TYPES[ext] ?? 'application/octet-stream';
  }

  static cacheControlFor(filePath: string): string {
    const ext = extname(filePath).toLowerCase();
    if (IMMUTABLE_EXTENSIONS.has(ext)) {
      return IMMUTABLE_CACHE_CONTROL;
    }
    return MANIFEST_CACHE_CONTROL;
  }

  static async plan(
    params: ArtifactPlanInput,
  ): Promise<VideoArtifactUploadPlan> {
    const {
      keys,
      hlsDir,
      hlsFiles,
      generatedThumbnailPath,
      storyboard,
      previewLocalPath,
      statFile,
    } = params;

    const toUploadItem = async (
      key: string,
      localPath: string,
    ): Promise<StorageBatchUploadFileItem> => {
      const { size } = await statFile(localPath);
      return {
        key,
        localPath,
        size,
        contentType: VideoArtifactUploadPlanner.contentTypeFor(localPath),
        cacheControl: VideoArtifactUploadPlanner.cacheControlFor(localPath),
      };
    };

    const parallelItems: StorageBatchUploadFileItem[] = [];
    let masterLocalPath: string | undefined;

    for (const filePath of hlsFiles) {
      const relPath = relative(hlsDir, filePath).replace(/\\/g, '/');
      if (relPath === 'master.m3u8') {
        masterLocalPath = filePath;
        continue;
      }
      parallelItems.push(await toUploadItem(keys.hlsKey(relPath), filePath));
    }

    if (!masterLocalPath) {
      throw new VideoProcessException(
        'Missing master.m3u8 in HLS output',
        VideoProcessErrorCode.TRANSCODE_FAILED,
      );
    }

    if (generatedThumbnailPath) {
      parallelItems.push(
        await toUploadItem(keys.thumbnailKey, generatedThumbnailPath),
      );
    }

    const storyboardVttKey = keys.storyboardKey(basename(storyboard.vttPath));
    parallelItems.push(
      await toUploadItem(storyboardVttKey, storyboard.vttPath),
    );

    const storyboardSpriteKeys: string[] = [];
    for (const spritePath of storyboard.spritePaths) {
      const spriteKey = keys.storyboardKey(basename(spritePath));
      storyboardSpriteKeys.push(spriteKey);
      parallelItems.push(await toUploadItem(spriteKey, spritePath));
    }

    parallelItems.push(await toUploadItem(keys.previewKey, previewLocalPath));

    const finalSequentialItems = [
      await toUploadItem(keys.masterPlaylistKey, masterLocalPath),
    ];

    return {
      parallelItems,
      finalSequentialItems,
      storyboardVttKey,
      storyboardSpriteKeys,
    };
  }
}

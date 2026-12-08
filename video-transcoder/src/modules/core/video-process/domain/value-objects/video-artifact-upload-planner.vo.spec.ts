import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { VideoProcessErrorCode } from '../enums/video-process-error-code.enum';
import { VideoProcessException } from '../exceptions/video-process.exception';
import { VideoArtifactUploadPlanner } from './video-artifact-upload-planner.vo';
import { VideoAssetKeys } from './video-asset-keys.vo';

const VIDEO_ID = 'c0a8012e-0000-4000-8000-000000000001';
const HLS_DIR = '/tmp/job/hls';

describe('VideoArtifactUploadPlanner', () => {
  it('partitions parallel artifacts vs master.m3u8 finalSequentialItems with Content-Type and Cache-Control', async () => {
    const keys = VideoAssetKeys.for(VIDEO_ID);
    const statFile = vi.fn(async (filePath: string) => ({
      size: filePath.endsWith('.ts') ? 4096 : 512,
    }));

    const plan = await VideoArtifactUploadPlanner.plan({
      keys,
      hlsDir: HLS_DIR,
      hlsFiles: [
        join(HLS_DIR, '720p', 'segment_000.ts'),
        join(HLS_DIR, '720p', 'playlist.m3u8'),
        join(HLS_DIR, 'master.m3u8'),
      ],
      generatedThumbnailPath: '/tmp/job/thumbnails/thumbnail.jpg',
      storyboard: {
        vttPath: '/tmp/job/storyboard/storyboard.vtt',
        spritePaths: ['/tmp/job/storyboard/sprite_000.jpg'],
      },
      previewLocalPath: '/tmp/job/previews/preview.mp4',
      statFile,
    });

    expect(plan.storyboardVttKey).toBe(
      `videos/${VIDEO_ID}/storyboard/storyboard.vtt`,
    );
    expect(plan.storyboardSpriteKeys).toEqual([
      `videos/${VIDEO_ID}/storyboard/sprite_000.jpg`,
    ]);

    expect(plan.finalSequentialItems).toEqual([
      {
        key: `videos/${VIDEO_ID}/hls/master.m3u8`,
        localPath: join(HLS_DIR, 'master.m3u8'),
        size: 512,
        contentType: 'application/vnd.apple.mpegurl',
        cacheControl: 'public, max-age=3600',
      },
    ]);

    expect(plan.parallelItems).toEqual([
      {
        key: `videos/${VIDEO_ID}/hls/720p/segment_000.ts`,
        localPath: join(HLS_DIR, '720p', 'segment_000.ts'),
        size: 4096,
        contentType: 'video/mp2t',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      {
        key: `videos/${VIDEO_ID}/hls/720p/playlist.m3u8`,
        localPath: join(HLS_DIR, '720p', 'playlist.m3u8'),
        size: 512,
        contentType: 'application/vnd.apple.mpegurl',
        cacheControl: 'public, max-age=3600',
      },
      {
        key: `videos/${VIDEO_ID}/thumbnails/thumbnail.jpg`,
        localPath: '/tmp/job/thumbnails/thumbnail.jpg',
        size: 512,
        contentType: 'image/jpeg',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      {
        key: `videos/${VIDEO_ID}/storyboard/storyboard.vtt`,
        localPath: '/tmp/job/storyboard/storyboard.vtt',
        size: 512,
        contentType: 'text/vtt',
        cacheControl: 'public, max-age=3600',
      },
      {
        key: `videos/${VIDEO_ID}/storyboard/sprite_000.jpg`,
        localPath: '/tmp/job/storyboard/sprite_000.jpg',
        size: 512,
        contentType: 'image/jpeg',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      {
        key: `videos/${VIDEO_ID}/previews/preview.mp4`,
        localPath: '/tmp/job/previews/preview.mp4',
        size: 512,
        contentType: 'video/mp4',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    ]);
  });

  it('omits thumbnail when generatedThumbnailPath is undefined', async () => {
    const keys = VideoAssetKeys.for(VIDEO_ID);
    const plan = await VideoArtifactUploadPlanner.plan({
      keys,
      hlsDir: HLS_DIR,
      hlsFiles: [join(HLS_DIR, 'master.m3u8')],
      storyboard: {
        vttPath: '/tmp/job/storyboard/storyboard.vtt',
        spritePaths: [],
      },
      previewLocalPath: '/tmp/job/previews/preview.mp4',
      statFile: async () => ({ size: 100 }),
    });

    expect(
      plan.parallelItems.some((item) => item.key.includes('thumbnails/')),
    ).toBe(false);
    expect(plan.finalSequentialItems).toHaveLength(1);
  });

  it('throws VideoProcessException when master.m3u8 is missing', async () => {
    const keys = VideoAssetKeys.for(VIDEO_ID);
    await expect(
      VideoArtifactUploadPlanner.plan({
        keys,
        hlsDir: HLS_DIR,
        hlsFiles: [join(HLS_DIR, '720p', 'playlist.m3u8')],
        storyboard: {
          vttPath: '/tmp/job/storyboard/storyboard.vtt',
          spritePaths: [],
        },
        previewLocalPath: '/tmp/job/previews/preview.mp4',
        statFile: async () => ({ size: 100 }),
      }),
    ).rejects.toMatchObject({
      code: VideoProcessErrorCode.TRANSCODE_FAILED,
    });

    await expect(
      VideoArtifactUploadPlanner.plan({
        keys,
        hlsDir: HLS_DIR,
        hlsFiles: [],
        storyboard: {
          vttPath: '/tmp/job/storyboard/storyboard.vtt',
          spritePaths: [],
        },
        previewLocalPath: '/tmp/job/previews/preview.mp4',
        statFile: async () => ({ size: 100 }),
      }),
    ).rejects.toBeInstanceOf(VideoProcessException);
  });
});

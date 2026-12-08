import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { VideoStorageKeys } from './video-storage-keys.vo';

describe('VideoStorageKeys', () => {
  const validUuid = '11111111-1111-4111-8111-111111111111';

  it('builds storagePrefix, folderKey, sourceVideoKey, and userThumbnailKey for a valid RFC UUID', () => {
    const keys = VideoStorageKeys.for(`  ${validUuid}  `);

    expect(keys.storagePrefix).toBe(`videos/${validUuid}`);
    expect(keys.folderKey).toBe(`videos/${validUuid}/`);
    expect(keys.sourceVideoKey('.mp4')).toBe(`videos/${validUuid}/video.mp4`);
    expect(keys.userThumbnailKey('.png')).toBe(
      `videos/${validUuid}/thumbnail.png`,
    );
  });

  it('exposes the 4 transcode artifact sub-prefixes', () => {
    expect(VideoStorageKeys.TRANSCODE_ARTIFACT_SUBPREFIXES).toEqual([
      'hls/',
      'storyboard/',
      'previews/',
      'thumbnails/',
    ]);
  });

  it.each([
    '',
    '   ',
    'vid-101',
    'not-a-uuid',
    '../11111111-1111-4111-8111-111111111111',
    '11111111-1111-4111-8111-111111111111/extra',
    '11111111-1111-0111-8111-111111111111', // version 0 invalid in RFC UUID
    '11111111-1111-4111-0111-111111111111', // variant 0 invalid in RFC UUID
  ])('rejects invalid videoId "%s" with BadRequestException', (invalidId) => {
    expect(() => VideoStorageKeys.for(invalidId)).toThrow(BadRequestException);
  });

  it.each(['', 'mp4', '.mp4/evil', '../.mp4', '.mp4 evil'])(
    'rejects invalid extension "%s" with BadRequestException',
    (badExt) => {
      const keys = VideoStorageKeys.for(validUuid);
      expect(() => keys.sourceVideoKey(badExt)).toThrow(BadRequestException);
      expect(() => keys.userThumbnailKey(badExt)).toThrow(BadRequestException);
    },
  );

  it('compares equality case-insensitively by videoId', () => {
    const lower = VideoStorageKeys.for(validUuid);
    const upper = VideoStorageKeys.for(validUuid.toUpperCase());
    const other = VideoStorageKeys.for('22222222-2222-4222-8222-222222222222');

    expect(lower.equals(upper)).toBe(true);
    expect(lower.equals(other)).toBe(false);
    expect(lower.equals(undefined)).toBe(false);
  });

  it('builds HLS and Storyboard storage keys for valid inputs', () => {
    const keys = VideoStorageKeys.for(validUuid);

    expect(keys.masterPlaylistKey()).toBe(
      `videos/${validUuid}/hls/master.m3u8`,
    );
    expect(keys.storyboardVttKey()).toBe(
      `videos/${validUuid}/storyboard/storyboard.vtt`,
    );
    expect(keys.renditionPlaylistKey('720p')).toBe(
      `videos/${validUuid}/hls/720p/playlist.m3u8`,
    );
    expect(keys.resolveHlsSegmentKey('720p', 'segment_000.ts')).toBe(
      `videos/${validUuid}/hls/720p/segment_000.ts`,
    );
    expect(keys.resolveHlsSegmentKey('720p', './segment_001.ts')).toBe(
      `videos/${validUuid}/hls/720p/segment_001.ts`,
    );
    expect(keys.resolveStoryboardSpriteKey('sprite_000.jpg')).toBe(
      `videos/${validUuid}/storyboard/sprite_000.jpg`,
    );
  });

  it.each([
    '',
    '../720p',
    '720p/../../etc',
    '720p\\evil',
    '720p with space',
  ])('rejects unsafe HLS rendition "%s"', (badRendition) => {
    const keys = VideoStorageKeys.for(validUuid);
    expect(() => keys.renditionPlaylistKey(badRendition)).toThrow(
      BadRequestException,
    );
    expect(() =>
      keys.resolveHlsSegmentKey(badRendition, 'segment_000.ts'),
    ).toThrow(BadRequestException);
  });

  it.each([
    '',
    '../master.m3u8',
    '../../secret.ts',
    '/etc/passwd',
    'sub\\seg.ts',
    'https://evil.com/seg.ts',
    'seg.ts?token=1',
    'seg.ts#frag',
    'seg\0.ts',
    '././seg.ts',
    'seg .ts',
  ])('rejects path-traversal or unsafe asset URI "%s"', (badUri) => {
    const keys = VideoStorageKeys.for(validUuid);
    expect(() => keys.resolveHlsSegmentKey('720p', badUri)).toThrow(
      BadRequestException,
    );
    expect(() => keys.resolveStoryboardSpriteKey(badUri)).toThrow(
      BadRequestException,
    );
  });
});

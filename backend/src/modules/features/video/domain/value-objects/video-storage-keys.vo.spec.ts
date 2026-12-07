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
});

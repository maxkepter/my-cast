import { describe, expect, it } from 'vitest';
import { InvalidStorageInputException } from '../exceptions/storage-domain.exception';
import { StorageKeyValidationPolicy } from './storage-key-validation.policy';

describe('StorageKeyValidationPolicy', () => {
  const policy = new StorageKeyValidationPolicy();
  const id = '123e4567-e89b-42d3-a456-426614174000';

  it('accepts normalized keys and extracts video folder', () => {
    expect(policy.normalize(`videos/${id}/hls/master.m3u8`)).toBe(
      `videos/${id}/hls/master.m3u8`,
    );
    expect(policy.videoFolder(`videos/${id}/video.mp4`)).toBe(`videos/${id}/`);
  });

  it.each([
    '../secret',
    'videos//file',
    'videos\\file',
    '/videos/file',
    'videos/\u0000x',
  ])('rejects unsafe key %s', (key) => {
    expect(() => policy.normalize(key)).toThrow(InvalidStorageInputException);
  });

  it.each(['/', 'videos/', 'videos/not-a-uuid/'])(
    'rejects dangerous delete prefix %s',
    (prefix) => {
      expect(() => policy.validateDeletePrefix(prefix)).toThrow(
        InvalidStorageInputException,
      );
    },
  );

  it.each(['hls', 'storyboard', 'previews', 'thumbnails', 'other'])(
    'rejects nested video delete prefix %s',
    (subfolder) => {
      expect(() =>
        policy.validateDeletePrefix(`videos/${id}/${subfolder}/`),
      ).toThrow(InvalidStorageInputException);
    },
  );

  it('accepts a UUID video folder for deletion', () => {
    expect(policy.validateDeletePrefix(`videos/${id}/`)).toBe(`videos/${id}/`);
  });
});

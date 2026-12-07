import { describe, expect, it } from 'vitest';
import { InvalidStorageInputException } from '../exceptions/storage-domain.exception';
import { StorageKeyValidationPolicy } from './storage-key-validation.policy';

describe('StorageKeyValidationPolicy', () => {
  const policy = new StorageKeyValidationPolicy();

  it('normalizes valid keys and rejects unsafe paths', () => {
    expect(policy.normalize('media/item-1/segments/001.bin')).toBe(
      'media/item-1/segments/001.bin',
    );
    expect(policy.normalize('podcasts/pod-1/cover.jpg')).toBe(
      'podcasts/pod-1/cover.jpg',
    );
  });

  it.each([
    '',
    'a'.repeat(501),
    '../secret',
    'media/../secret',
    './secret',
    'media/./secret',
    'media/.',
    'media//file',
    'media\\file',
    '/media/file',
    'media/\u0000x',
  ])('rejects unsafe key %s', (key) => {
    expect(() => policy.normalize(key)).toThrow(InvalidStorageInputException);
  });

  it('validates folderKey with trailing slash and at least 2 segments', () => {
    expect(policy.validateFolderKey('media/item-1/')).toBe('media/item-1/');
    expect(policy.validateFolderKey('podcasts/pod-1/season-1/')).toBe(
      'podcasts/pod-1/season-1/',
    );
  });

  it.each(['/', 'media/', 'media/item-1', '../item-1/'])(
    'rejects invalid folderKey %s',
    (folderKey) => {
      expect(() => policy.validateFolderKey(folderKey)).toThrow(
        InvalidStorageInputException,
      );
    },
  );

  it('asserts object key is a file inside target folderKey', () => {
    expect(
      policy.assertKeyInFolder('media/item-1/source.bin', 'media/item-1/'),
    ).toBe('media/item-1/source.bin');
    expect(
      policy.assertKeyInFolder(
        'media/item-1/renditions/720p/seg_001.ts',
        'media/item-1/',
      ),
    ).toBe('media/item-1/renditions/720p/seg_001.ts');

    expect(() =>
      policy.assertKeyInFolder('media/item-1/', 'media/item-1/'),
    ).toThrow(InvalidStorageInputException);
    expect(() =>
      policy.assertKeyInFolder('media/item-1/sub/', 'media/item-1/'),
    ).toThrow(InvalidStorageInputException);
    expect(() =>
      policy.assertKeyInFolder('media/item-2/source.bin', 'media/item-1/'),
    ).toThrow(InvalidStorageInputException);
  });

  it('normalizes relative subPrefixes and blocks root/traversal attempts', () => {
    expect(policy.normalizeRelativeSubPrefix('renditions')).toBe('renditions/');
    expect(policy.normalizeRelativeSubPrefix('renditions/')).toBe(
      'renditions/',
    );
    expect(policy.normalizeRelativeSubPrefix('a/b')).toBe('a/b/');

    expect(() => policy.normalizeRelativeSubPrefix('')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => policy.normalizeRelativeSubPrefix('/')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => policy.normalizeRelativeSubPrefix('/renditions/')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => policy.normalizeRelativeSubPrefix('../')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => policy.normalizeRelativeSubPrefix('./')).toThrow(
      InvalidStorageInputException,
    );
  });

  it('extracts candidate ancestor folder keys from deepest to shallowest (>= 2 segments)', () => {
    expect(policy.extractCandidateFolderKeys('a/b/c/f.txt')).toEqual([
      'a/b/c/',
      'a/b/',
    ]);
    expect(
      policy.extractCandidateFolderKeys('podcasts/pod-1/ep-1.mp3'),
    ).toEqual(['podcasts/pod-1/']);
    expect(policy.extractCandidateFolderKeys('a/f.txt')).toEqual([]);
    expect(policy.extractCandidateFolderKeys('f.txt')).toEqual([]);
  });

  it('validates delete prefixes generically requiring at least 2 segments', () => {
    expect(policy.validateDeletePrefix('media/item-1/')).toBe('media/item-1/');
    expect(policy.validateDeletePrefix('media/item-1')).toBe('media/item-1/');
    expect(policy.validateDeletePrefix('media/item-1/renditions/')).toBe(
      'media/item-1/renditions/',
    );

    expect(() => policy.validateDeletePrefix('/')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => policy.validateDeletePrefix('media/')).toThrow(
      InvalidStorageInputException,
    );
    expect(() => policy.validateDeletePrefix('single')).toThrow(
      InvalidStorageInputException,
    );
  });
});

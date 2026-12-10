import { describe, expect, it } from 'vitest';
import {
  RFC_UUID_REGEX,
  UUID_REGEX,
  isRfcUuid,
  isUuid,
  toDeterministicUuid,
} from './uuid.util';

describe('uuid.util', () => {
  describe('isUuid', () => {
    it('accepts loose 8-4-4-4-12 hex UUIDs regardless of version or variant', () => {
      expect(isUuid('11111111-1111-1111-1111-111111111111')).toBe(true);
      expect(isUuid('550E8400-E29B-41D4-A716-446655440000')).toBe(true);
      expect(isUuid('00000000-0000-0000-0000-000000000000')).toBe(true);
    });

    it('rejects non-strings, malformed strings, and untrimmed strings', () => {
      expect(isUuid('')).toBe(false);
      expect(isUuid('not-a-uuid')).toBe(false);
      expect(isUuid(' 550e8400-e29b-41d4-a716-446655440000 ')).toBe(false);
      expect(isUuid('550e8400-e29b-41d4-a716-44665544000g')).toBe(false);
      expect(isUuid(null)).toBe(false);
      expect(isUuid(undefined)).toBe(false);
      expect(isUuid(123)).toBe(false);
    });
  });

  describe('isRfcUuid', () => {
    it('accepts valid RFC 4122 v1-v5 UUIDs', () => {
      expect(isRfcUuid('550e8400-e29b-11d4-a716-446655440000')).toBe(true);
      expect(isRfcUuid('550e8400-e29b-41d4-8716-446655440000')).toBe(true);
      expect(isRfcUuid('550E8400-E29B-51D4-B716-446655440000')).toBe(true);
    });

    it('rejects non-RFC version/variant nibbles and invalid inputs', () => {
      expect(isRfcUuid('11111111-1111-1111-1111-111111111111')).toBe(false);
      expect(isRfcUuid('00000000-0000-0000-0000-000000000000')).toBe(false);
      expect(isRfcUuid('550e8400-e29b-61d4-a716-446655440000')).toBe(false);
      expect(isRfcUuid('550e8400-e29b-41d4-c716-446655440000')).toBe(false);
      expect(isRfcUuid(null)).toBe(false);
    });
  });

  describe('toDeterministicUuid', () => {
    it('returns a deterministic RFC-valid v4-formatted UUID for the same seed', () => {
      const first = toDeterministicUuid('user.created:123');
      const second = toDeterministicUuid('user.created:123');
      const other = toDeterministicUuid('user.created:456');

      expect(first).toBe(second);
      expect(first).not.toBe(other);
      expect(UUID_REGEX.test(first)).toBe(true);
      expect(RFC_UUID_REGEX.test(first)).toBe(true);
    });
  });
});

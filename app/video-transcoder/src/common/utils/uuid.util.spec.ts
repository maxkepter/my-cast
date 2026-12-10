import { describe, expect, it } from 'vitest';
import { isRfcUuid, isUuid, RFC_UUID_REGEX, UUID_REGEX } from './uuid.util';

describe('uuid.util', () => {
  describe('isUuid', () => {
    it('accepts valid 8-4-4-4-12 hex UUIDs regardless of version or variant', () => {
      expect(isUuid('00000000-0000-0000-0000-000000000000')).toBe(true);
      expect(isUuid('ffffffff-ffff-ffff-ffff-ffffffffffff')).toBe(true);
      expect(isUuid('C0A8012E-0000-4000-8000-000000000001')).toBe(true);
      expect(UUID_REGEX.test('12345678-1234-9234-c234-1234567890ab')).toBe(
        true,
      );
    });

    it('rejects non-UUID strings and non-string values', () => {
      for (const value of [
        '',
        '   ',
        'not-a-uuid',
        'c0a8012e-0000-4000-8000-00000000000',
        'c0a8012e-0000-4000-8000-0000000000011',
        'g0a8012e-0000-4000-8000-000000000001',
        ' c0a8012e-0000-4000-8000-000000000001 ',
        null,
        undefined,
        123,
        {},
      ]) {
        expect(isUuid(value)).toBe(false);
      }
    });
  });

  describe('isRfcUuid', () => {
    it('accepts valid RFC 4122 v1-v5 UUIDs (case-insensitive)', () => {
      expect(isRfcUuid('11111111-1111-1111-8111-111111111111')).toBe(true);
      expect(isRfcUuid('22222222-2222-2222-9222-222222222222')).toBe(true);
      expect(isRfcUuid('33333333-3333-3333-a333-333333333333')).toBe(true);
      expect(isRfcUuid('c0a8012e-0000-4000-8000-000000000001')).toBe(true);
      expect(isRfcUuid('55555555-5555-5555-B555-555555555555')).toBe(true);
      expect(RFC_UUID_REGEX.test('c0a8012e-0000-4000-8000-000000000001')).toBe(
        true,
      );
    });

    it('rejects nil, non-v1-v5 versions, invalid variants, and non-strings', () => {
      for (const value of [
        '00000000-0000-0000-0000-000000000000',
        'ffffffff-ffff-ffff-ffff-ffffffffffff',
        '66666666-6666-6666-8666-666666666666', // v6
        '77777777-7777-7777-8777-777777777777', // v7
        '44444444-4444-4444-0444-444444444444', // variant 0
        '44444444-4444-4444-c444-444444444444', // variant c
        'not-a-uuid',
        ' c0a8012e-0000-4000-8000-000000000001 ',
        '',
        null,
        undefined,
        123,
      ]) {
        expect(isRfcUuid(value)).toBe(false);
      }
    });
  });
});

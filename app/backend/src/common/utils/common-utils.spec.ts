import { describe, expect, it } from 'vitest';
import { toIsoString } from './date.util';
import { isUniqueViolation } from './db-error.util';
import { toSafeInteger, validateSafeInteger } from './number.util';
import { escapeLikePattern, normalizeTokens } from './search.util';
import { isValidSecret } from './secret.util';
import { validateEndpoint } from './url.util';

describe('common utils', () => {
  describe('secret.util', () => {
    it('accepts printable ASCII non-empty trimmed secrets and rejects invalid values', () => {
      expect(isValidSecret('my-secret-123!')).toBe(true);
      expect(isValidSecret('')).toBe(false);
      expect(isValidSecret('  padded  ')).toBe(false);
      expect(isValidSecret('has space')).toBe(false);
      expect(isValidSecret(null)).toBe(false);
      expect(isValidSecret(123)).toBe(false);
    });
  });

  describe('number.util', () => {
    it('converts valid non-negative safe integers and rejects invalid ones', () => {
      expect(toSafeInteger(0, 'quota')).toBe(0);
      expect(toSafeInteger('42', 'quota')).toBe(42);
      expect(() => toSafeInteger(-1, 'quota')).toThrow(
        'quota must be a non-negative safe integer.',
      );
      expect(() => toSafeInteger(1.5, 'quota')).toThrow(
        'quota must be a non-negative safe integer.',
      );
      expect(() =>
        validateSafeInteger(
          Number.MAX_SAFE_INTEGER + 1,
          'quota',
          (m) => new TypeError(m),
        ),
      ).toThrow(TypeError);
    });
  });

  describe('db-error.util', () => {
    it('detects Postgres 23505 and MySQL ER_DUP_ENTRY', () => {
      expect(isUniqueViolation({ code: '23505' })).toBe(true);
      expect(isUniqueViolation({ code: 'ER_DUP_ENTRY' })).toBe(true);
      expect(isUniqueViolation({ code: '23503' })).toBe(false);
      expect(isUniqueViolation(null)).toBe(false);
    });
  });

  describe('url.util', () => {
    it('allows loopback by default and blocks when blockLoopback is true', () => {
      expect(() => validateEndpoint('http://localhost:9000')).not.toThrow();
      expect(() =>
        validateEndpoint('http://localhost:9000', { blockLoopback: true }),
      ).toThrow();
      expect(() =>
        validateEndpoint('http://127.0.0.1:9000', {
          blockLoopback: true,
          errorFactory: (m) => new TypeError(m),
        }),
      ).toThrow(TypeError);
      expect(() =>
        validateEndpoint('https://s3.example.com', { blockLoopback: true }),
      ).not.toThrow();
    });
  });

  describe('search.util', () => {
    it('normalizes tokens with deduplication and max limit', () => {
      expect(normalizeTokens([' a ', 'b', 'a', '', '  '])).toEqual(['a', 'b']);
      expect(
        normalizeTokens(['1', '2', '3', '4', '5', '6', '7', '8', '9']),
      ).toHaveLength(8);
      expect(normalizeTokens(['1', '2', '3'], 2)).toEqual(['1', '2']);
    });

    it('escapes LIKE wildcards and backslashes', () => {
      expect(escapeLikePattern('100%_test\\path')).toBe(
        '100\\%\\_test\\\\path',
      );
    });
  });

  describe('date.util', () => {
    it('formats Date instances to ISO strings and passes strings through', () => {
      const date = new Date('2026-01-01T00:00:00.000Z');
      expect(toIsoString(date)).toBe('2026-01-01T00:00:00.000Z');
      expect(toIsoString('2026-01-01T00:00:00.000Z')).toBe(
        '2026-01-01T00:00:00.000Z',
      );
    });
  });
});

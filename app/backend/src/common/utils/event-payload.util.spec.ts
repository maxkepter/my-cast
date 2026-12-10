import { describe, expect, it } from 'vitest';
import { extractEventId, parseObjectPayload } from './event-payload.util';
import { isRfcUuid, toDeterministicUuid } from './uuid.util';

describe('event-payload.util', () => {
  describe('parseObjectPayload', () => {
    it('returns plain object payloads as-is', () => {
      const payload = { videoId: '123', reason: 'failed' };
      expect(parseObjectPayload(payload)).toBe(payload);
    });

    it('parses valid JSON object strings', () => {
      expect(parseObjectPayload('{"id":"abc","count":2}')).toEqual({
        id: 'abc',
        count: 2,
      });
    });

    it('throws on arrays, primitives, null, or invalid JSON', () => {
      expect(() => parseObjectPayload(null, 'DeleteStorageEvent')).toThrow(
        'Invalid DeleteStorageEvent payload',
      );
      expect(() => parseObjectPayload(['a'], 'DeleteStorageEvent')).toThrow(
        'Invalid DeleteStorageEvent payload',
      );
      expect(() => parseObjectPayload(42)).toThrow('Invalid payload');
      expect(() => parseObjectPayload('[1,2]', 'DeleteStorageEvent')).toThrow(
        'Invalid DeleteStorageEvent JSON payload',
      );
      expect(() => parseObjectPayload('"hello"')).toThrow(
        'Invalid payload JSON payload',
      );
      expect(() => parseObjectPayload('{bad-json')).toThrow();
    });
  });

  describe('extractEventId', () => {
    it('returns trimmed raw.id when it is a valid UUID', () => {
      const eventId = extractEventId(
        { id: ' 11111111-1111-4111-8111-111111111111 ' },
        '{"id":"111"}',
      );
      expect(eventId).toBe('11111111-1111-4111-8111-111111111111');
    });

    it('falls back to fallbackIds when raw.id is missing or non-UUID', () => {
      const eventId = extractEventId(
        { id: 'not-a-uuid' },
        '{"id":"not-a-uuid"}',
        {
          fallbackIds: [
            undefined,
            'bad',
            ' 22222222-2222-4222-8222-222222222222 ',
          ],
        },
      );
      expect(eventId).toBe('22222222-2222-4222-8222-222222222222');
    });

    it('falls back to deterministic SHA-256 UUID with optional seedPrefix', () => {
      const serialized = '{"videoId":"abc"}';
      const withoutPrefix = extractEventId({}, serialized);
      const withPrefix = extractEventId({ id: 'not-uuid' }, serialized, {
        fallbackIds: ['also-not-uuid'],
        seedPrefix: 'video.transcode.dlq',
      });

      expect(withoutPrefix).toBe(toDeterministicUuid(serialized));
      expect(withPrefix).toBe(
        toDeterministicUuid(`video.transcode.dlq:${serialized}`),
      );
      expect(withPrefix).not.toBe(withoutPrefix);
      expect(isRfcUuid(withoutPrefix)).toBe(true);
      expect(isRfcUuid(withPrefix)).toBe(true);
    });
  });
});

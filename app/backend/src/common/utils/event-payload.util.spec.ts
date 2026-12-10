import { describe, expect, it } from 'vitest';
import { DomainEvent } from '../domain/domain-event';
import {
  extractEventId,
  normalizeDomainEventPayload,
  parseObjectPayload,
} from './event-payload.util';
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

  describe('normalizeDomainEventPayload', () => {
    class TestEvent extends DomainEvent {
      static readonly EVENT_NAME = 'test.event';
      constructor(public readonly value: string) {
        super();
      }
      getEventName(): string {
        return TestEvent.EVENT_NAME;
      }
    }

    it('normalizes an object DomainEvent and extracts id', () => {
      const event = new TestEvent('hello');
      const result = normalizeDomainEventPayload(event, (json) =>
        TestEvent.deserialize(json),
      );
      expect(result.payload).toBe(event);
      expect(result.serialized).toBe(JSON.stringify(event));
      expect(result.rawId).toBe(event.id);
    });

    it('deserializes a JSON string DomainEvent and extracts id', () => {
      const event = new TestEvent('world');
      const json = JSON.stringify(event);
      const result = normalizeDomainEventPayload(json, (raw) =>
        TestEvent.deserialize(raw),
      );
      expect(result.payload).toBeInstanceOf(TestEvent);
      expect(result.payload.value).toBe('world');
      expect(result.serialized).toBe(json);
      expect(result.rawId).toBe(event.id);
    });

    it('returns undefined rawId when id is missing or empty', () => {
      const rawJson = JSON.stringify({ id: '', value: 'no-id' });
      const result = normalizeDomainEventPayload(rawJson, (raw) =>
        TestEvent.deserialize(raw),
      );
      expect(result.rawId).toBeUndefined();
      expect(result.serialized).toBe(rawJson);
    });
  });
});

import { DomainEvent } from '../domain/domain-event';
import { isUuid, toDeterministicUuid } from './uuid.util';

export interface ExtractEventIdOptions {
  fallbackIds?: Array<unknown>;
  seedPrefix?: string;
}

export function parseObjectPayload(
  raw: unknown,
  label = 'payload',
): Record<string, unknown> {
  if (typeof raw === 'string') {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Invalid ${label} JSON payload`);
    }
    return parsed as Record<string, unknown>;
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`Invalid ${label} payload`);
  }

  return raw as Record<string, unknown>;
}

export function extractEventId(
  raw: Record<string, unknown>,
  serializedPayload: string,
  options?: ExtractEventIdOptions,
): string {
  if (typeof raw.id === 'string') {
    const trimmed = raw.id.trim();
    if (isUuid(trimmed)) {
      return trimmed;
    }
  }

  for (const candidate of options?.fallbackIds ?? []) {
    if (typeof candidate === 'string') {
      const trimmed = candidate.trim();
      if (isUuid(trimmed)) {
        return trimmed;
      }
    }
  }

  const seed = options?.seedPrefix
    ? `${options.seedPrefix}:${serializedPayload}`
    : serializedPayload;

  return toDeterministicUuid(seed);
}

export function normalizeDomainEventPayload<T extends DomainEvent>(
  raw: T | string,
  deserializeFn: (json: string) => T,
): { payload: T; serialized: string; rawId?: string } {
  if (typeof raw === 'string') {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const rawId =
      typeof parsed?.id === 'string' && parsed.id.length > 0
        ? parsed.id
        : undefined;
    return {
      payload: deserializeFn(raw),
      serialized: raw,
      rawId,
    };
  }

  const rawId =
    typeof raw?.id === 'string' && raw.id.length > 0 ? raw.id : undefined;
  return {
    payload: raw,
    serialized: JSON.stringify(raw),
    rawId,
  };
}

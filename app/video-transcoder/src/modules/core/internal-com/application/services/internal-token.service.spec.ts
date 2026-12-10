import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { InternalComConfigurationException } from '../../domain/exceptions/internal-com.exception';
import { InternalTokenService } from './internal-token.service';

function makeService(secret: unknown): InternalTokenService {
  const config = {
    get: (key: string) => (key === 'INTERNAL_SERVICE_KEY' ? secret : undefined),
  } as unknown as ConfigService;
  return new InternalTokenService(config);
}

describe('InternalTokenService', () => {
  it('returns valid printable ASCII secret from getSigningKey', () => {
    const service = makeService('super-secret-key_123!');
    expect(service.getSigningKey()).toBe('super-secret-key_123!');
  });

  it('throws InternalComConfigurationException when secret is missing or malformed', () => {
    for (const invalid of [
      undefined,
      '',
      '   ',
      ' leading',
      'trailing ',
      'bad\nline',
      'bad space',
      123,
    ]) {
      const service = makeService(invalid);
      expect(() => service.getSigningKey()).toThrow(
        InternalComConfigurationException,
      );
    }
  });

  it('verifies matching key using constant-time SHA-256 comparison', () => {
    const service = makeService('valid-internal-secret');
    expect(service.verifyKey('valid-internal-secret')).toBe(true);
    expect(service.verifyKey('wrong-internal-secret')).toBe(false);
    expect(service.verifyKey('valid-internal-secre')).toBe(false);
    expect(service.verifyKey('')).toBe(false);
    expect(service.verifyKey(undefined)).toBe(false);
    expect(service.verifyKey(['valid-internal-secret'])).toBe(false);
  });

  it('returns false in verifyKey when configured secret is missing or invalid', () => {
    expect(makeService(undefined).verifyKey('anything')).toBe(false);
    expect(makeService('').verifyKey('')).toBe(false);
    expect(makeService(' bad').verifyKey(' bad')).toBe(false);
  });
});

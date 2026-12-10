import { createHash, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  INTERNAL_SERVICE_KEY_ENV,
  InternalTokenContract,
} from '../../contracts/internal-com.contract';
import { InternalComConfigurationException } from '../../domain/exceptions/internal-com.exception';

function isValidSecret(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value === value.trim() &&
    !/[^\x21-\x7e]/.test(value)
  );
}

@Injectable()
export class InternalTokenService implements InternalTokenContract {
  constructor(private readonly config: ConfigService) {}

  getSigningKey(): string {
    const secret = this.config.get<string>(INTERNAL_SERVICE_KEY_ENV);
    if (!isValidSecret(secret)) {
      throw new InternalComConfigurationException();
    }
    return secret;
  }

  verifyKey(suppliedKey: unknown): boolean {
    const expected = this.config.get<string>(INTERNAL_SERVICE_KEY_ENV);
    if (!isValidSecret(expected) || typeof suppliedKey !== 'string') {
      return false;
    }

    const expectedDigest = createHash('sha256').update(expected).digest();
    const suppliedDigest = createHash('sha256').update(suppliedKey).digest();
    return timingSafeEqual(expectedDigest, suppliedDigest);
  }
}

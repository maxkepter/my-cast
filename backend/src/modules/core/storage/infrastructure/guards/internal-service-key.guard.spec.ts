import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { InternalServiceKeyGuard } from './internal-service-key.guard';

describe('InternalServiceKeyGuard', () => {
  const createContext = (
    headers: Record<string, string | string[] | undefined>,
  ): ExecutionContext =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers }),
      }),
    }) as unknown as ExecutionContext;

  const createGuard = (secret?: string): InternalServiceKeyGuard => {
    const config = {
      get: (key: string) =>
        key === 'INTERNAL_STORAGE_SHARED_SECRET' ? secret : undefined,
    } as unknown as ConfigService;
    return new InternalServiceKeyGuard(config);
  };

  it('allows requests with a matching x-internal-service-key header', () => {
    const guard = createGuard('super-secret-internal-key');
    expect(
      guard.canActivate(
        createContext({
          'x-internal-service-key': 'super-secret-internal-key',
        }),
      ),
    ).toBe(true);
  });

  it('throws 401 Unauthorized when header is missing', () => {
    const guard = createGuard('super-secret-internal-key');
    expect(() => guard.canActivate(createContext({}))).toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 Unauthorized when header is an array', () => {
    const guard = createGuard('super-secret-internal-key');
    expect(() =>
      guard.canActivate(
        createContext({
          'x-internal-service-key': ['super-secret-internal-key'],
        }),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('throws 401 Unauthorized when header length differs from configured secret', () => {
    const guard = createGuard('super-secret-internal-key');
    expect(() =>
      guard.canActivate(createContext({ 'x-internal-service-key': 'short' })),
    ).toThrow(UnauthorizedException);
  });

  it('throws 401 Unauthorized when header secret is wrong with same length', () => {
    const guard = createGuard('super-secret-internal-key');
    expect(() =>
      guard.canActivate(
        createContext({
          'x-internal-service-key': 'super-secret-internal-kez',
        }),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('throws 401 Unauthorized when INTERNAL_STORAGE_SHARED_SECRET is unconfigured or empty', () => {
    const undefinedGuard = createGuard(undefined);
    const emptyGuard = createGuard('');
    expect(() =>
      undefinedGuard.canActivate(
        createContext({ 'x-internal-service-key': 'any-key' }),
      ),
    ).toThrow(UnauthorizedException);
    expect(() =>
      emptyGuard.canActivate(createContext({ 'x-internal-service-key': '' })),
    ).toThrow(UnauthorizedException);
  });
});

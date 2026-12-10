import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  INTERNAL_SERVICE_KEY_HEADER,
  InternalTokenContract,
} from '../../contracts/internal-com.contract';
import { InternalTokenGuard } from './internal-token.guard';

function makeContext(headers: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
  } as unknown as ExecutionContext;
}

describe('InternalTokenGuard', () => {
  it('allows request when verifyKey returns true', () => {
    const tokenService: InternalTokenContract = {
      getSigningKey: () => 'secret',
      verifyKey: vi.fn().mockReturnValue(true),
    };
    const guard = new InternalTokenGuard(tokenService);

    expect(
      guard.canActivate(
        makeContext({ [INTERNAL_SERVICE_KEY_HEADER]: 'secret' }),
      ),
    ).toBe(true);
    expect(tokenService.verifyKey).toHaveBeenCalledWith('secret');
  });

  it('throws UnauthorizedException when verifyKey returns false', () => {
    const tokenService: InternalTokenContract = {
      getSigningKey: () => 'secret',
      verifyKey: vi.fn().mockReturnValue(false),
    };
    const guard = new InternalTokenGuard(tokenService);

    expect(() =>
      guard.canActivate(makeContext({ [INTERNAL_SERVICE_KEY_HEADER]: 'bad' })),
    ).toThrow(UnauthorizedException);
  });
});

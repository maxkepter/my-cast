import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  INTERNAL_SERVICE_KEY_HEADER,
  INTERNAL_TOKEN_CONTRACT,
  InternalTokenContract,
} from '../../contracts/internal-com.contract';

@Injectable()
export class InternalTokenGuard implements CanActivate {
  constructor(
    @Inject(INTERNAL_TOKEN_CONTRACT)
    private readonly tokenService: InternalTokenContract,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers?: Record<string, unknown>;
    }>();
    const supplied = request.headers?.[INTERNAL_SERVICE_KEY_HEADER];
    if (!this.tokenService.verifyKey(supplied)) {
      throw new UnauthorizedException();
    }
    return true;
  }
}

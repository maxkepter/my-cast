import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Request } from 'express';

@Injectable()
export class InternalServiceKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('INTERNAL_STORAGE_SHARED_SECRET');
    const request = context.switchToHttp().getRequest<Request>();
    const supplied = request.headers['x-internal-service-key'];
    if (!expected || typeof supplied !== 'string')
      throw new UnauthorizedException();

    const expectedDigest = createHash('sha256').update(expected).digest();
    const suppliedDigest = createHash('sha256').update(supplied).digest();
    if (!timingSafeEqual(expectedDigest, suppliedDigest))
      throw new UnauthorizedException();
    return true;
  }
}

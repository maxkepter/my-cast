import { applyDecorators, UseGuards } from '@nestjs/common';
import { InternalTokenGuard } from '../guards/internal-token.guard';

export const InternalEndpoint = () =>
  applyDecorators(UseGuards(InternalTokenGuard));

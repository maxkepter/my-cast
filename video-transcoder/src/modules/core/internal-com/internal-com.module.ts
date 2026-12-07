import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { InternalTokenService } from './application/services/internal-token.service';
import {
  INTERNAL_HTTP_CLIENT,
  INTERNAL_TOKEN_CONTRACT,
} from './contracts/internal-com.contract';
import { InternalHttpClientService } from './infra/clients/internal-http-client.service';
import { InternalTokenGuard } from './infra/guards/internal-token.guard';

@Global()
@Module({
  imports: [ConfigModule],
  controllers: [],
  providers: [
    InternalTokenService,
    { provide: INTERNAL_TOKEN_CONTRACT, useExisting: InternalTokenService },
    InternalHttpClientService,
    { provide: INTERNAL_HTTP_CLIENT, useExisting: InternalHttpClientService },
    InternalTokenGuard,
  ],
  exports: [
    INTERNAL_TOKEN_CONTRACT,
    INTERNAL_HTTP_CLIENT,
    InternalTokenService,
    InternalHttpClientService,
    InternalTokenGuard,
  ],
})
export class InternalComModule {}

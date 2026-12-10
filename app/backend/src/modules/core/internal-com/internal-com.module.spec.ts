import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import {
  INTERNAL_HTTP_CLIENT,
  INTERNAL_TOKEN_CONTRACT,
} from './contracts/internal-com.contract';
import { InternalTokenService } from './application/services/internal-token.service';
import { InternalHttpClientService } from './infra/clients/internal-http-client.service';
import { InternalTokenGuard } from './infra/guards/internal-token.guard';
import { InternalComModule } from './internal-com.module';

describe('InternalComModule', () => {
  it('wires and exports token service, http client, and guard without throwing on empty env', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        InternalComModule,
      ],
    }).compile();

    const tokenContract = moduleRef.get(INTERNAL_TOKEN_CONTRACT);
    const tokenService = moduleRef.get(InternalTokenService);
    const httpClient = moduleRef.get(INTERNAL_HTTP_CLIENT);
    const httpClientService = moduleRef.get(InternalHttpClientService);
    const guard = moduleRef.get(InternalTokenGuard);

    expect(tokenContract).toBe(tokenService);
    expect(httpClient).toBe(httpClientService);
    expect(guard).toBeInstanceOf(InternalTokenGuard);

    await moduleRef.close();
  });
});

import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  INTERNAL_SERVICE_KEY_HEADER,
  InternalTokenContract,
} from '../../contracts/internal-com.contract';
import {
  InternalComConfigurationException,
  InternalHttpException,
  InternalOriginMismatchException,
} from '../../domain/exceptions/internal-com.exception';
import { InternalTokenService } from '../../application/services/internal-token.service';
import { InternalHttpClientService } from './internal-http-client.service';

function makeConfig(values: Record<string, unknown>): ConfigService {
  return {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  } as unknown as ConfigService;
}

function makeClient(
  values: Record<string, unknown>,
  tokenService?: InternalTokenContract,
): InternalHttpClientService {
  const config = makeConfig(values);
  return new InternalHttpClientService(
    config,
    tokenService ?? new InternalTokenService(config),
  );
}

async function listen(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<Server> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

function origin(server: Server): string {
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('InternalHttpClientService', () => {
  const servers: Server[] = [];

  afterEach(async () => {
    await Promise.all(
      servers
        .splice(0)
        .map(
          (server) =>
            new Promise<void>((resolve, reject) =>
              server.close((err) => (err ? reject(err) : resolve())),
            ),
        ),
    );
    vi.restoreAllMocks();
  });

  it('constructs lazily without throwing when BACKEND_URL or INTERNAL_SERVICE_KEY are empty', () => {
    expect(() => makeClient({})).not.toThrow();
  });

  it('blocks requests whose origin differs from BACKEND_URL before signing or sending', async () => {
    const handler = vi.fn();
    const other = await listen(handler);
    servers.push(other);

    const service = makeClient({
      BACKEND_URL: 'http://127.0.0.1:3999',
      INTERNAL_SERVICE_KEY: 'fixture-key',
    });

    await expect(
      service.get(`${origin(other)}/api/v1/storage/test`),
    ).rejects.toThrow(InternalOriginMismatchException);
    await expect(
      service.get(`//127.0.0.1:${(other.address() as AddressInfo).port}/test`),
    ).rejects.toThrow(InternalOriginMismatchException);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails closed when INTERNAL_SERVICE_KEY is missing or malformed', async () => {
    const handler = vi.fn();
    const server = await listen(handler);
    servers.push(server);

    const service = makeClient({
      BACKEND_URL: origin(server),
      INTERNAL_SERVICE_KEY: '   ',
    });

    await expect(service.get('/api/v1/storage/test')).rejects.toThrow(
      InternalComConfigurationException,
    );
    expect(handler).not.toHaveBeenCalled();
  });

  it('strips caller x-internal-service-key, signs request, supports JSON, Buffer, Readable and params', async () => {
    const requests: Array<{
      method?: string;
      url?: string;
      headers: IncomingMessage['headers'];
      body: string;
    }> = [];

    const server = await listen((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        requests.push({
          method: req.method,
          url: req.url,
          headers: req.headers,
          body: Buffer.concat(chunks).toString(),
        });
        res.setHeader('content-type', 'application/json');
        res.end('{"ok":true}');
      });
    });
    servers.push(server);

    const service = makeClient({
      BACKEND_URL: origin(server),
      INTERNAL_SERVICE_KEY: 'real-secret',
    });

    const jsonRes = await service.post<{ ok: boolean }>(
      '/api/v1/storage/batch-confirm',
      { folderKey: 'media/1/' },
      {
        params: { dryRun: true, skip: undefined },
        headers: {
          'X-Internal-Service-Key': 'spoofed',
          'x-custom': 'yes',
        },
      },
    );
    expect(jsonRes).toEqual({ ok: true });
    expect(requests[0].url).toBe('/api/v1/storage/batch-confirm?dryRun=true');
    expect(requests[0].headers[INTERNAL_SERVICE_KEY_HEADER]).toBe(
      'real-secret',
    );
    expect(requests[0].headers['x-custom']).toBe('yes');
    expect(requests[0].headers['content-type']).toBe('application/json');
    expect(requests[0].body).toBe('{"folderKey":"media/1/"}');

    await service.put('/api/v1/storage/upload', Readable.from(['stream-data']));
    expect(requests[1].method).toBe('PUT');
    expect(requests[1].headers['content-type']).toBe(
      'application/octet-stream',
    );
    expect(requests[1].body).toBe('stream-data');

    await service.patch('/api/v1/storage/upload', Buffer.from('buf-data'), {
      headers: { 'Content-Type': 'application/custom' },
    });
    expect(requests[2].method).toBe('PATCH');
    expect(requests[2].headers['content-type']).toBe('application/custom');
    expect(requests[2].body).toBe('buf-data');
  });

  it('blocks 3xx redirects via maxRedirects: 0', async () => {
    const otherHandler = vi.fn();
    const other = await listen(otherHandler);
    const backend = await listen((_req, res) => {
      res.writeHead(302, { location: `${origin(other)}/leak` });
      res.end();
    });
    servers.push(backend, other);

    const service = makeClient({
      BACKEND_URL: origin(backend),
      INTERNAL_SERVICE_KEY: 'real-secret',
    });

    await expect(service.get('/api/v1/storage/redirect')).rejects.toThrow();
    expect(otherHandler).not.toHaveBeenCalled();
  });

  it('throws InternalHttpException with status, data, and response on non-2xx responses', async () => {
    const server = await listen((_req, res) => {
      res.writeHead(409, { 'content-type': 'application/json' });
      res.end('{"message":"Node conflict"}');
    });
    servers.push(server);

    const service = makeClient({
      BACKEND_URL: origin(server),
      INTERNAL_SERVICE_KEY: 'real-secret',
    });

    try {
      await service.delete('/api/v1/storage/item');
      expect.unreachable('Expected InternalHttpException');
    } catch (err) {
      expect(err).toBeInstanceOf(InternalHttpException);
      const httpErr = err as InternalHttpException;
      expect(httpErr.status).toBe(409);
      expect(httpErr.data).toEqual({ message: 'Node conflict' });
      expect(httpErr.response).toEqual({
        status: 409,
        data: { message: 'Node conflict' },
      });
    }
  });

  it('aborts on timeoutMs and caller AbortSignal without wrapping in InternalHttpException', async () => {
    const server = await listen((_req, res) => {
      const timer = setTimeout(() => {
        res.end('too late');
      }, 300);
      res.on('close', () => clearTimeout(timer));
    });
    servers.push(server);

    const service = makeClient({
      BACKEND_URL: origin(server),
      INTERNAL_SERVICE_KEY: 'real-secret',
    });

    await expect(
      service.get('/api/v1/storage/slow', { timeoutMs: 30 }),
    ).rejects.toSatisfy((err: unknown) => {
      return !(err instanceof InternalHttpException);
    });

    const controller = new AbortController();
    controller.abort();
    await expect(
      service.get('/api/v1/storage/aborted', { signal: controller.signal }),
    ).rejects.toSatisfy((err: unknown) => {
      return !(err instanceof InternalHttpException);
    });
  });
});

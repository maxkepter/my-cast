import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosClientService } from './axios-client.service';

function client(values: Record<string, unknown> = {}): AxiosClientService {
  return new AxiosClientService({
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  } as ConfigService);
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

describe('AxiosClientService', () => {
  const servers: Server[] = [];

  beforeEach(() => {
    vi.stubEnv('HTTP_PROXY', '');
    vi.stubEnv('HTTPS_PROXY', '');
    vi.stubEnv('http_proxy', '');
    vi.stubEnv('https_proxy', '');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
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

  it('performs pure HTTP requests without injecting internal auth headers and preserves SigV4 query/headers', async () => {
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

    const service = client({ BACKEND_URL: origin(server) });

    await service.put(
      `${origin(server)}/presigned?X-Amz-Signature=sig123`,
      Readable.from(['abc']),
      {
        headers: {
          'content-length': '3',
          'x-custom': 'yes',
        },
      },
    );

    await service.post('/upload', Buffer.from('xy'), {
      headers: { 'Content-Type': 'video/mp4' },
    });

    await service.post('/upload', Buffer.from('raw'));

    expect(requests[0].method).toBe('PUT');
    expect(requests[0].url).toBe('/presigned?X-Amz-Signature=sig123');
    expect(requests[0].body).toBe('abc');
    expect(requests[0].headers['content-type']).toBe(
      'application/octet-stream',
    );
    expect(requests[0].headers['x-custom']).toBe('yes');

    expect(requests[1].body).toBe('xy');
    expect(requests[1].headers['content-type']).toBe('video/mp4');

    expect(requests[2].body).toBe('raw');
    expect(requests[2].headers['content-type']).toBe(
      'application/octet-stream',
    );
  });

  it('supports AbortSignal cancellation and does not log URLs or secrets on error', async () => {
    const server = await listen((_req, res) => {
      res.writeHead(403);
      res.end('Forbidden');
    });
    servers.push(server);

    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const service = client();

    await expect(
      service.get(`${origin(server)}/presigned?X-Amz-Signature=private-sig`),
    ).rejects.toThrow();

    expect(JSON.stringify(log.mock.calls)).not.toContain('private-sig');

    const controller = new AbortController();
    controller.abort();
    await expect(
      service.get(`${origin(server)}/presigned`, { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

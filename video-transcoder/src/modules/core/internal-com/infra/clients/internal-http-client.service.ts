import { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  INTERNAL_SERVICE_KEY_HEADER,
  INTERNAL_TOKEN_CONTRACT,
  InternalHttpClientContract,
  InternalHttpRequestConfig,
  InternalRequestBody,
  InternalTokenContract,
} from '../../contracts/internal-com.contract';
import {
  InternalHttpException,
  InternalOriginMismatchException,
} from '../../domain/exceptions/internal-com.exception';

function isReadableStream(value: unknown): value is Readable {
  return (
    value instanceof Readable ||
    (typeof value === 'object' &&
      value !== null &&
      typeof (value as { pipe?: unknown }).pipe === 'function')
  );
}

function hasHeaderCaseInsensitive(
  headers: Record<string, string>,
  targetName: string,
): boolean {
  const lower = targetName.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === lower);
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

@Injectable()
export class InternalHttpClientService implements InternalHttpClientContract {
  constructor(
    private readonly config: ConfigService,
    @Inject(INTERNAL_TOKEN_CONTRACT)
    private readonly tokenService: InternalTokenContract,
  ) {}

  async get<T = unknown>(
    pathOrUrl: string,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>('GET', pathOrUrl, undefined, config);
  }

  async post<T = unknown>(
    pathOrUrl: string,
    body?: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>('POST', pathOrUrl, body, config);
  }

  async put<T = unknown>(
    pathOrUrl: string,
    body?: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>('PUT', pathOrUrl, body, config);
  }

  async patch<T = unknown>(
    pathOrUrl: string,
    body?: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>('PATCH', pathOrUrl, body, config);
  }

  async delete<T = unknown>(
    pathOrUrl: string,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>('DELETE', pathOrUrl, undefined, config);
  }

  private getBaseUrl(): string {
    return (
      this.config.get<string>('BACKEND_URL', 'http://localhost:3000') ||
      'http://localhost:3000'
    );
  }

  private getDefaultTimeoutMs(): number {
    const raw = Number(this.config.get('BACKEND_TIMEOUT', 30000));
    return Number.isFinite(raw) && raw > 0 ? raw : 30000;
  }

  private resolveInternalUrl(
    pathOrUrl: string,
    params?: Record<string, string | number | boolean | undefined>,
  ): URL {
    const base = new URL(this.getBaseUrl());
    const target = new URL(pathOrUrl, base);
    if (target.origin !== base.origin) {
      throw new InternalOriginMismatchException(
        `Target origin ${target.origin} does not match ${base.origin}`,
      );
    }
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined) {
          target.searchParams.set(key, String(value));
        }
      }
    }
    return target;
  }

  private sanitizeAndSignHeaders(
    callerHeaders: Record<string, string> | undefined,
    body: InternalRequestBody,
  ): {
    headers: Record<string, string>;
    serializedBody: BodyInit | undefined;
    isReadable: boolean;
  } {
    const headers: Record<string, string> = {};
    if (callerHeaders) {
      for (const [key, value] of Object.entries(callerHeaders)) {
        if (key.toLowerCase() !== INTERNAL_SERVICE_KEY_HEADER) {
          headers[key] = value;
        }
      }
    }

    headers[INTERNAL_SERVICE_KEY_HEADER] = this.tokenService.getSigningKey();

    if (body === undefined) {
      return { headers, serializedBody: undefined, isReadable: false };
    }

    if (isReadableStream(body)) {
      if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
        headers['content-type'] = 'application/octet-stream';
      }
      return {
        headers,
        serializedBody: Readable.toWeb(body) as unknown as BodyInit,
        isReadable: true,
      };
    }

    if (Buffer.isBuffer(body) || body instanceof Uint8Array) {
      if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
        headers['content-type'] = 'application/octet-stream';
      }
      return {
        headers,
        serializedBody: body as unknown as BodyInit,
        isReadable: false,
      };
    }

    if (typeof body === 'string') {
      if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
        headers['content-type'] = 'text/plain; charset=utf-8';
      }
      return { headers, serializedBody: body, isReadable: false };
    }

    if (!hasHeaderCaseInsensitive(headers, 'content-type')) {
      headers['content-type'] = 'application/json';
    }
    return {
      headers,
      serializedBody: JSON.stringify(body),
      isReadable: false,
    };
  }

  private buildSignal(
    config?: InternalHttpRequestConfig,
  ): AbortSignal | undefined {
    const timeoutMs = config?.timeoutMs ?? this.getDefaultTimeoutMs();
    const timeoutSignal =
      timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;
    const callerSignal = config?.signal;

    if (timeoutSignal && callerSignal) {
      return AbortSignal.any([timeoutSignal, callerSignal]);
    }
    return timeoutSignal ?? callerSignal;
  }

  private async request<T>(
    method: string,
    pathOrUrl: string,
    body: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    const target = this.resolveInternalUrl(pathOrUrl, config?.params);
    const { headers, serializedBody, isReadable } = this.sanitizeAndSignHeaders(
      config?.headers,
      body,
    );
    const signal = this.buildSignal(config);

    const init: RequestInit & { duplex?: 'half' } = {
      method,
      headers,
      redirect: 'error',
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
      ...(signal ? { signal } : {}),
      ...(isReadable ? { duplex: 'half' } : {}),
    };

    const response = await fetch(target.toString(), init);

    if (!response.ok) {
      const rawText = await response.text();
      const data = rawText.length > 0 ? tryParseJson(rawText) : undefined;
      throw new InternalHttpException(
        `Internal HTTP ${method} failed with status ${response.status}`,
        response.status,
        data,
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const rawText = await response.text();
    if (rawText.length === 0) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return JSON.parse(rawText) as T;
    }

    return tryParseJson(rawText) as T;
  }
}

import { Readable } from 'node:stream';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosHeaders, AxiosInstance, Method } from 'axios';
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

@Injectable()
export class InternalHttpClientService implements InternalHttpClientContract {
  private readonly client: AxiosInstance = axios.create({
    maxRedirects: 0,
    proxy: false,
  });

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

  private async request<T>(
    method: Method,
    pathOrUrl: string,
    data: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T> {
    const baseURL = this.getBaseUrl();
    const base = new URL(baseURL);
    const target = new URL(pathOrUrl, base);
    if (target.origin !== base.origin) {
      throw new InternalOriginMismatchException(
        `Target origin ${target.origin} does not match ${base.origin}`,
      );
    }

    const headers = new AxiosHeaders(config?.headers);
    headers.delete(INTERNAL_SERVICE_KEY_HEADER);
    headers.set(INTERNAL_SERVICE_KEY_HEADER, this.tokenService.getSigningKey());
    if (
      data instanceof Readable ||
      Buffer.isBuffer(data) ||
      data instanceof Uint8Array
    ) {
      headers.setContentType('application/octet-stream', false);
    }

    const timeout = config?.timeoutMs ?? this.getDefaultTimeoutMs();

    try {
      const response = await this.client.request<T>({
        method,
        baseURL,
        url: pathOrUrl,
        data,
        headers,
        params: config?.params,
        timeout,
        signal: config?.signal,
      });
      return response.data;
    } catch (err: unknown) {
      if (axios.isAxiosError(err) && err.response) {
        throw new InternalHttpException(
          `Internal HTTP ${method} failed with status ${err.response.status}`,
          err.response.status,
          err.response.data,
        );
      }
      throw err;
    }
  }
}

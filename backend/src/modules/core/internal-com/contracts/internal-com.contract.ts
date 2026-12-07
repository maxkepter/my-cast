import { Readable } from 'node:stream';

export const INTERNAL_SERVICE_KEY_HEADER = 'x-internal-service-key' as const;
export const INTERNAL_SERVICE_KEY_ENV = 'INTERNAL_SERVICE_KEY' as const;

export const INTERNAL_TOKEN_CONTRACT = Symbol('INTERNAL_TOKEN_CONTRACT');
export const INTERNAL_HTTP_CLIENT = Symbol('INTERNAL_HTTP_CLIENT');

export interface InternalTokenContract {
  getSigningKey(): string;
  verifyKey(suppliedKey: unknown): boolean;
}

export type InternalRequestBody =
  | Record<string, unknown>
  | unknown[]
  | string
  | Buffer
  | Uint8Array
  | Readable
  | undefined;

export interface InternalHttpRequestConfig {
  headers?: Record<string, string>;
  params?: Record<string, string | number | boolean | undefined>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface InternalHttpClientContract {
  get<T = unknown>(
    pathOrUrl: string,
    config?: InternalHttpRequestConfig,
  ): Promise<T>;
  post<T = unknown>(
    pathOrUrl: string,
    body?: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T>;
  put<T = unknown>(
    pathOrUrl: string,
    body?: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T>;
  patch<T = unknown>(
    pathOrUrl: string,
    body?: InternalRequestBody,
    config?: InternalHttpRequestConfig,
  ): Promise<T>;
  delete<T = unknown>(
    pathOrUrl: string,
    config?: InternalHttpRequestConfig,
  ): Promise<T>;
}

export const MockInternalTokenContract: InternalTokenContract = {
  getSigningKey: () => 'mock-internal-service-key',
  verifyKey: (suppliedKey: unknown) =>
    suppliedKey === 'mock-internal-service-key',
};

export const MockInternalHttpClient: InternalHttpClientContract = {
  get: async <T = unknown>() => ({}) as T,
  post: async <T = unknown>() => ({}) as T,
  put: async <T = unknown>() => ({}) as T,
  patch: async <T = unknown>() => ({}) as T,
  delete: async <T = unknown>() => undefined as T,
};

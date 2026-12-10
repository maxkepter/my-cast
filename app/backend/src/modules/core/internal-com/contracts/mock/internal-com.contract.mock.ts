import {
  InternalHttpClientContract,
  InternalTokenContract,
} from '../internal-com.contract';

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

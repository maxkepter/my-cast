import { Readable } from 'node:stream';

export interface StorageUploadPayload {
  key: string;
  body: Buffer | Uint8Array | Readable;
  originalName?: string;
  contentType?: string;
  contentLength?: number;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

export interface StorageUploadResult {
  storageId: string;
  key: string;
  etag: string;
  originalName?: string;
}

export interface StoragePresignedUrlOptions {
  expiresIn?: number;
  contentType?: string;
}

export interface StoragePresignedDownloadResult {
  storageId: string;
  key: string;
  url: string;
  expiresIn?: number;
}

export interface StoragePresignedUploadResult {
  storageId: string;
  key: string;
  url: string;
  options?: StoragePresignedUrlOptions;
}

export interface BatchPresignItem {
  key: string;
  size: number;
}

export interface BatchPresignUploadInput {
  folderKey: string;
  nodeId: string;
  expiresInSeconds?: number;
  items: BatchPresignItem[];
}

export interface BatchPresignUploadResult {
  folderKey: string;
  nodeId: string;
  expiresAt: string;
  urls: Array<{ key: string; url: string; expiresAt: string }>;
}

export interface BatchConfirmUploadInput {
  folderKey: string;
  nodeId: string;
  keys: string[];
}

export interface BatchConfirmUploadResult {
  folderKey: string;
  nodeId: string;
  confirmed: boolean;
  confirmedCount: number;
  totalFolderBytes: number;
  missingKeys: string[];
}

export interface DeleteFolderSubPrefixesInput {
  folderKey: string;
  nodeId: string;
  subPrefixes: string[];
}

export interface DeleteFolderSubPrefixesResult {
  folderKey: string;
  nodeId: string;
  deletedCount: number;
  remainingFolderBytes: number;
}

export const STORAGE_CONTRACT = Symbol('STORAGE_CONTRACT');
export const CLOUD_STORAGE_SERVICE = Symbol('CLOUD_STORAGE_SERVICE');

export interface StorageContract {
  upload(payload: StorageUploadPayload): Promise<StorageUploadResult>;
  delete(storageId: string): Promise<void>;
  exists(storageId: string): Promise<boolean>;
  getPresignedDownloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;
  uploadGetPresignedDownloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;
  getPresignedUploadUrl(
    storageId: string,
    options?: StoragePresignedUrlOptions,
  ): Promise<StoragePresignedUploadResult>;
  getUrlByStorageId(storageId: string): Promise<StoragePresignedDownloadResult>;
  downloadToFile(storageId: string, destinationPath: string): Promise<string>;
  batchPresignUpload(
    input: BatchPresignUploadInput,
  ): Promise<BatchPresignUploadResult>;
  batchConfirmUpload(
    input: BatchConfirmUploadInput,
  ): Promise<BatchConfirmUploadResult>;
  deleteFolderSubPrefixes(
    input: DeleteFolderSubPrefixesInput,
  ): Promise<DeleteFolderSubPrefixesResult>;

  // Backwards compatibility aliases
  getPresignedDowloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;
  uploadGetPresignedDowloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;
}

export const MockStorageContract: StorageContract = {
  upload: async (
    payload: StorageUploadPayload,
  ): Promise<StorageUploadResult> => ({
    storageId: payload.key,
    key: payload.key,
    etag: 'mock-etag-12345',
    originalName: payload.originalName,
  }),
  delete: async (_storageId: string): Promise<void> => {},
  exists: async (_storageId: string): Promise<boolean> => true,
  getPresignedDownloadUrl: async (
    storageId: string,
    expiresIn = 3600,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId,
    key: storageId,
    url: `https://mock-storage.local/${storageId}?expires=${expiresIn}`,
    expiresIn,
  }),
  uploadGetPresignedDownloadUrl: async (
    payload: StorageUploadPayload,
    expiresIn = 3600,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId: payload.key,
    key: payload.key,
    url: `https://mock-storage.local/${payload.key}?expires=${expiresIn}`,
    expiresIn,
  }),
  getPresignedUploadUrl: async (
    storageId: string,
    options?: StoragePresignedUrlOptions,
  ): Promise<StoragePresignedUploadResult> => ({
    storageId,
    key: storageId,
    url: `https://mock-storage.local/upload/${storageId}?expires=${options?.expiresIn ?? 3600}`,
    options,
  }),
  getUrlByStorageId: async (
    storageId: string,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId,
    key: storageId,
    url: `https://mock-storage.local/${storageId}?expires=3600`,
    expiresIn: 3600,
  }),
  downloadToFile: async (
    _storageId: string,
    destinationPath: string,
  ): Promise<string> => destinationPath,
  batchPresignUpload: async (
    input: BatchPresignUploadInput,
  ): Promise<BatchPresignUploadResult> => {
    const expiresAt = new Date(
      Date.now() + (input.expiresInSeconds ?? 3600) * 1000,
    ).toISOString();
    return {
      folderKey: input.folderKey,
      nodeId: input.nodeId,
      expiresAt,
      urls: input.items.map((item) => ({
        key: item.key,
        url: `https://mock-storage.local/upload/${item.key}`,
        expiresAt,
      })),
    };
  },
  batchConfirmUpload: async (
    input: BatchConfirmUploadInput,
  ): Promise<BatchConfirmUploadResult> => ({
    folderKey: input.folderKey,
    nodeId: input.nodeId,
    confirmed: true,
    confirmedCount: input.keys.length,
    totalFolderBytes: 0,
    missingKeys: [],
  }),
  deleteFolderSubPrefixes: async (
    input: DeleteFolderSubPrefixesInput,
  ): Promise<DeleteFolderSubPrefixesResult> => ({
    folderKey: input.folderKey,
    nodeId: input.nodeId,
    deletedCount: 0,
    remainingFolderBytes: 0,
  }),
  getPresignedDowloadUrl: async (
    storageId: string,
    expiresIn = 3600,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId,
    key: storageId,
    url: `https://mock-storage.local/${storageId}?expires=${expiresIn}`,
    expiresIn,
  }),
  uploadGetPresignedDowloadUrl: async (
    payload: StorageUploadPayload,
    expiresIn = 3600,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId: payload.key,
    key: payload.key,
    url: `https://mock-storage.local/${payload.key}?expires=${expiresIn}`,
    expiresIn,
  }),
};

import { StorageObjectStatus } from '../../domain/enums/storage-object-status.enum';
import {
  StorageBatchPublicPresignInput,
  StorageContract,
  StorageFolderConfirmInput,
  StorageFolderConfirmResult,
  StoragePresignedDownloadResult,
  StoragePresignedUploadResult,
  StoragePresignedUrlOptions,
  StorageUploadPayload,
  StorageUploadResult,
} from '../storage.contract';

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
    nodeId: 'mock-node-1',
    options,
  }),
  confirmFolderUpload: async (
    input: StorageFolderConfirmInput,
  ): Promise<StorageFolderConfirmResult> => ({
    folderKey: input.folderKey,
    nodeId: 'mock-node-1',
    etag: 'mock-etag-12345',
    totalBytes: 1048576,
  }),
  readObjectText: async (
    _storageId: string,
    _maxBytes?: number,
  ): Promise<string> => '',
  getPublicPresignedDownloadUrl: async (
    storageId: string,
    expiresIn = 3600,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId,
    key: storageId,
    url: `https://mock-storage.local/${storageId}?expires=${expiresIn}`,
    expiresIn,
  }),
  batchGetPublicPresignedDownloadUrls: async (
    input: StorageBatchPublicPresignInput,
  ): Promise<Record<string, string>> => {
    const expiresIn = input.expiresIn ?? 3600;
    return Object.fromEntries(
      input.keys.map((key) => [
        key,
        `https://mock-storage.local/${key}?expires=${expiresIn}`,
      ]),
    );
  },
  getUrlByStorageId: async (
    storageId: string,
  ): Promise<StoragePresignedDownloadResult> => ({
    storageId,
    key: storageId,
    url: `https://mock-storage.local/${storageId}?expires=3600`,
    expiresIn: 3600,
  }),
  updateStorageEntityStatus: async (
    storageKey: string,
    _status: StorageObjectStatus,
  ): Promise<StorageUploadResult> => ({
    storageId: storageKey,
    key: storageKey,
    etag: 'mock-etag-12345',
    nodeId: 'mock-node-1',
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

export const STORAGE_INTERNAL_CONTRACT = Symbol('STORAGE_INTERNAL_CONTRACT');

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

export interface StorageInternalContract {
  batchPresignUpload(
    input: BatchPresignUploadInput,
  ): Promise<BatchPresignUploadResult>;
  batchConfirmUpload(
    input: BatchConfirmUploadInput,
  ): Promise<BatchConfirmUploadResult>;
  deleteFolderSubPrefixes(
    input: DeleteFolderSubPrefixesInput,
  ): Promise<DeleteFolderSubPrefixesResult>;
}

export const MockStorageInternalContract: StorageInternalContract = {
  batchPresignUpload: async (input) => ({
    folderKey: input.folderKey,
    nodeId: input.nodeId,
    expiresAt: new Date(0).toISOString(),
    urls: [],
  }),
  batchConfirmUpload: async (input) => ({
    folderKey: input.folderKey,
    nodeId: input.nodeId,
    confirmed: true,
    confirmedCount: input.keys.length,
    totalFolderBytes: 0,
    missingKeys: [],
  }),
  deleteFolderSubPrefixes: async (input) => ({
    folderKey: input.folderKey,
    nodeId: input.nodeId,
    deletedCount: 0,
    remainingFolderBytes: 0,
  }),
};

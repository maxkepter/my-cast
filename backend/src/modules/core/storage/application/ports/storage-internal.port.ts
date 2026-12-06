export const STORAGE_INTERNAL_CONTRACT = Symbol('STORAGE_INTERNAL_CONTRACT');

export interface BatchPresignItem {
  key: string;
  size: number;
}

export interface BatchPresignUploadInput {
  videoId: string;
  nodeId: string;
  expiresInSeconds?: number;
  items: BatchPresignItem[];
}

export interface BatchPresignUploadResult {
  videoId: string;
  nodeId: string;
  expiresAt: string;
  urls: Array<{ key: string; url: string; expiresAt: string }>;
}

export interface BatchConfirmUploadInput {
  videoId: string;
  nodeId: string;
  keys: string[];
}

export interface BatchConfirmUploadResult {
  confirmed: boolean;
  confirmedCount: number;
  totalFolderBytes: number;
  missingKeys: string[];
}

export interface CleanupArtifactsInput {
  videoId: string;
  nodeId: string;
}

export interface CleanupArtifactsResult {
  videoId: string;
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
  cleanupArtifacts(
    input: CleanupArtifactsInput,
  ): Promise<CleanupArtifactsResult>;
}

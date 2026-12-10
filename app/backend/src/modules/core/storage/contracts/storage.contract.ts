import { Readable } from 'node:stream';
import { StorageObjectStatus } from '../domain/enums/storage-object-status.enum';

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
  nodeId?: string;
}

export interface StoragePresignedUrlOptions {
  expiresIn?: number;
  contentType?: string;
  originalName?: string;
  contentLength?: number;
  nodeId?: string;
  folderKey?: string;
}

export interface StorageFolderConfirmInput {
  folderKey: string;
  requiredKeys: string[];
}

export interface StorageFolderConfirmResult {
  folderKey: string;
  nodeId: string;
  etag: string;
  totalBytes: number;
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
  nodeId?: string;
  options?: StoragePresignedUrlOptions;
}

export interface StorageBatchPublicPresignInput {
  folderKey: string;
  keys: string[];
  expiresIn?: number;
}

export const STORAGE_CONTRACT = Symbol('STORAGE_CONTRACT');

export interface StorageContract {
  /**
   * Tải tệp tin lên hệ thống lưu trữ (S3/MinIO) thông qua luồng dữ liệu hoặc Buffer.
   *
   * @param payload - Dữ liệu tệp tải lên (Buffer/Stream, metadata, contentType, v.v.).
   * @returns Thông tin kết quả lưu trữ gồm storageId, key, etag và tên gốc.
   */
  upload(payload: StorageUploadPayload): Promise<StorageUploadResult>;

  /**
   * Xóa một đối tượng lưu trữ khỏi hệ thống theo định danh `storageId`.
   *
   * @param storageId - Định danh duy nhất của đối tượng lưu trữ cần xóa.
   */
  delete(storageId: string): Promise<void>;

  /**
   * Kiểm tra sự tồn tại của một đối tượng lưu trữ trong hệ thống theo định danh `storageId`.
   *
   * @param storageId - Định danh đối tượng lưu trữ cần kiểm tra.
   * @returns `true` nếu đối tượng tồn tại, ngược lại trả về `false`.
   */
  exists(storageId: string): Promise<boolean>;

  /**
   * Sinh URL presigned có thời hạn cho phép client tải xuống (download/read) đối tượng lưu trữ.
   *
   * @param storageId - Định danh đối tượng lưu trữ.
   * @param expiresIn - Thời gian hiệu lực của URL tính bằng giây (mặc định cấu hình hệ thống).
   * @returns Thông tin presigned download URL và thời gian hết hạn.
   */
  getPresignedDownloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;

  /**
   * Tải tệp tin lên hệ thống lưu trữ đồng thời sinh ngay presigned URL để tải về sau khi tải lên thành công.
   *
   * @param payload - Dữ liệu tệp tải lên.
   * @param expiresIn - Thời gian hiệu lực của URL download tính bằng giây.
   * @returns Kết quả chứa URL tải xuống vừa được sinh.
   */
  uploadGetPresignedDownloadUrl(
    payload: StorageUploadPayload,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;

  /**
   * Sinh URL presigned cho phép client tải dữ liệu trực tiếp (upload) lên storage node tương ứng.
   *
   * @param storageId - Định danh hoặc khóa đối tượng sẽ được lưu.
   * @param options - Tùy chọn cấu hình presigned upload (expiresIn, contentType).
   * @returns Thông tin presigned upload URL cho client.
   */
  getPresignedUploadUrl(
    storageId: string,
    options?: StoragePresignedUrlOptions,
  ): Promise<StoragePresignedUploadResult>;

  /**
   * Lấy URL tải xuống dựa theo `storageId` đã lưu trữ trong cơ sở dữ liệu.
   *
   * @param storageId - Định danh đối tượng lưu trữ.
   * @returns Thông tin đường dẫn tải xuống của đối tượng.
   */
  getUrlByStorageId(storageId: string): Promise<StoragePresignedDownloadResult>;

  /**
   * Cập nhật trạng thái của đối tượng lưu trữ theo `storageKey`.
   *
   * @param storageKey - Khóa đối tượng lưu trữ.
   * @param status - Trạng thái mới của đối tượng lưu trữ.
   * @returns Thông tin kết quả lưu trữ sau khi cập nhật.
   */
  updateStorageEntityStatus(
    storageKey: string,
    status: StorageObjectStatus,
  ): Promise<StorageUploadResult>;
  confirmFolderUpload(
    input: StorageFolderConfirmInput,
  ): Promise<StorageFolderConfirmResult>;

  /**
   * Đọc nội dung văn bản UTF-8 của một đối tượng lưu trữ qua kết nối nội bộ với giới hạn kích thước tối đa.
   *
   * @param storageId - Định danh hoặc khóa đối tượng lưu trữ.
   * @param maxBytes - Giới hạn kích thước tối đa tính bằng byte (mặc định 2 MB).
   * @returns Nội dung văn bản UTF-8 của đối tượng.
   */
  readObjectText(storageId: string, maxBytes?: number): Promise<string>;

  /**
   * Sinh URL presigned tải xuống theo endpoint công khai (`publicUrl || endpoint`) của storage node.
   *
   * @param storageId - Định danh đối tượng lưu trữ.
   * @param expiresIn - Thời gian hiệu lực của URL tính bằng giây.
   * @returns Thông tin presigned download URL công khai.
   */
  getPublicPresignedDownloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;

  /**
   * Ký lô song song các URL presigned tải xuống công khai cho danh sách khóa con trong cùng một thư mục.
   *
   * @param input - Thông tin thư mục gốc, danh sách khóa con và thời gian hiệu lực.
   * @returns Bản đồ ánh xạ từ từng khóa con sang URL presigned công khai tương ứng.
   */
  batchGetPublicPresignedDownloadUrls(
    input: StorageBatchPublicPresignInput,
  ): Promise<Record<string, string>>;

  // Backwards compatibility aliases
  /**
   * Alias tương thích ngược cho `getPresignedDownloadUrl`.
   *
   * @param storageId - Định danh đối tượng lưu trữ.
   * @param expiresIn - Thời gian hiệu lực tính bằng giây.
   */
  getPresignedDowloadUrl(
    storageId: string,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadResult>;

  /**
   * Alias tương thích ngược cho `uploadGetPresignedDownloadUrl`.
   *
   * @param payload - Dữ liệu tệp tải lên.
   * @param expiresIn - Thời gian hiệu lực tính bằng giây.
   */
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

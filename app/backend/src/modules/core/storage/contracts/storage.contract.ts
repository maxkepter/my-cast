import { Readable } from 'node:stream';
import { StorageObjectStatus } from '../domain/enums/storage-object-status.enum';

export class StorageUploadReq {
  key!: string;
  body!: Buffer | Uint8Array | Readable;
  originalName?: string;
  contentType?: string;
  contentLength?: number;
  cacheControl?: string;
  metadata?: Record<string, string>;
}

export class StorageUploadRes {
  storageId!: string;
  key!: string;
  etag!: string;
  originalName?: string;
  nodeId?: string;

  static of(params: {
    storageId: string;
    key: string;
    etag: string;
    originalName?: string;
    nodeId?: string;
  }): StorageUploadRes {
    const res = new StorageUploadRes();
    res.storageId = params.storageId;
    res.key = params.key;
    res.etag = params.etag;
    res.originalName = params.originalName;
    res.nodeId = params.nodeId;
    return res;
  }
}

export class StoragePresignedUrlOptionsReq {
  expiresIn?: number;
  contentType?: string;
  originalName?: string;
  contentLength?: number;
  nodeId?: string;
  folderKey?: string;
}

export class StorageFolderConfirmReq {
  folderKey!: string;
  requiredKeys!: string[];
}

export class StorageFolderConfirmRes {
  folderKey!: string;
  nodeId!: string;
  etag!: string;
  totalBytes!: number;

  static of(params: {
    folderKey: string;
    nodeId: string;
    etag: string;
    totalBytes: number;
  }): StorageFolderConfirmRes {
    const res = new StorageFolderConfirmRes();
    res.folderKey = params.folderKey;
    res.nodeId = params.nodeId;
    res.etag = params.etag;
    res.totalBytes = params.totalBytes;
    return res;
  }
}

export class StoragePresignedDownloadRes {
  storageId!: string;
  key!: string;
  url!: string;
  expiresIn?: number;

  static of(params: {
    storageId: string;
    key: string;
    url: string;
    expiresIn?: number;
  }): StoragePresignedDownloadRes {
    const res = new StoragePresignedDownloadRes();
    res.storageId = params.storageId;
    res.key = params.key;
    res.url = params.url;
    res.expiresIn = params.expiresIn;
    return res;
  }
}

export class StoragePresignedUploadRes {
  storageId!: string;
  key!: string;
  url!: string;
  nodeId?: string;
  options?: StoragePresignedUrlOptionsReq;

  static of(params: {
    storageId: string;
    key: string;
    url: string;
    nodeId?: string;
    options?: StoragePresignedUrlOptionsReq;
  }): StoragePresignedUploadRes {
    const res = new StoragePresignedUploadRes();
    res.storageId = params.storageId;
    res.key = params.key;
    res.url = params.url;
    res.nodeId = params.nodeId;
    res.options = params.options;
    return res;
  }
}

export class StorageBatchPublicPresignReq {
  folderKey!: string;
  keys!: string[];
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
  upload(payload: StorageUploadReq): Promise<StorageUploadRes>;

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
  ): Promise<StoragePresignedDownloadRes>;

  /**
   * Tải tệp tin lên hệ thống lưu trữ đồng thời sinh ngay presigned URL để tải về sau khi tải lên thành công.
   *
   * @param payload - Dữ liệu tệp tải lên.
   * @param expiresIn - Thời gian hiệu lực của URL download tính bằng giây.
   * @returns Kết quả chứa URL tải xuống vừa được sinh.
   */
  uploadGetPresignedDownloadUrl(
    payload: StorageUploadReq,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadRes>;

  /**
   * Sinh URL presigned cho phép client tải dữ liệu trực tiếp (upload) lên storage node tương ứng.
   *
   * @param storageId - Định danh hoặc khóa đối tượng sẽ được lưu.
   * @param options - Tùy chọn cấu hình presigned upload (expiresIn, contentType).
   * @returns Thông tin presigned upload URL cho client.
   */
  getPresignedUploadUrl(
    storageId: string,
    options?: StoragePresignedUrlOptionsReq,
  ): Promise<StoragePresignedUploadRes>;

  /**
   * Lấy URL tải xuống dựa theo `storageId` đã lưu trữ trong cơ sở dữ liệu.
   *
   * @param storageId - Định danh đối tượng lưu trữ.
   * @returns Thông tin đường dẫn tải xuống của đối tượng.
   */
  getUrlByStorageId(storageId: string): Promise<StoragePresignedDownloadRes>;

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
  ): Promise<StorageUploadRes>;
  confirmFolderUpload(
    input: StorageFolderConfirmReq,
  ): Promise<StorageFolderConfirmRes>;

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
  ): Promise<StoragePresignedDownloadRes>;

  /**
   * Ký lô song song các URL presigned tải xuống công khai cho danh sách khóa con trong cùng một thư mục.
   *
   * @param input - Thông tin thư mục gốc, danh sách khóa con và thời gian hiệu lực.
   * @returns Bản đồ ánh xạ từ từng khóa con sang URL presigned công khai tương ứng.
   */
  batchGetPublicPresignedDownloadUrls(
    input: StorageBatchPublicPresignReq,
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
  ): Promise<StoragePresignedDownloadRes>;

  /**
   * Alias tương thích ngược cho `uploadGetPresignedDownloadUrl`.
   *
   * @param payload - Dữ liệu tệp tải lên.
   * @param expiresIn - Thời gian hiệu lực tính bằng giây.
   */
  uploadGetPresignedDowloadUrl(
    payload: StorageUploadReq,
    expiresIn?: number,
  ): Promise<StoragePresignedDownloadRes>;
}

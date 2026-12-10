import { apiClient } from "@/lib/api-client";
import { extractApiErrorMessage, getHttpStatusCode } from "../lib/http-error";
import {
  CreateStorageNodeInput,
  StorageAdminServiceContract,
  StorageNode,
  StorageNodeHealthRes,
  StorageNodeListQuery,
  StorageNodeListRes,
  StorageQuotaUnit,
  UpdateStorageNodeInput,
} from "@/types/storage-admin";

export { formatBytes } from "../lib/format";

export function toQuotaBytes(value: number, unit: StorageQuotaUnit): number {
  if (value <= 0 || isNaN(value)) return 0;
  const multipliers: Record<StorageQuotaUnit, number> = {
    GB: 1024 * 1024 * 1024,
    TB: 1024 * 1024 * 1024 * 1024,
  };
  return Math.round(value * (multipliers[unit] ?? multipliers.GB));
}

export function getStorageNodeWebhookUrl(nodeId: string): string {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";
  return `${baseUrl}/videos/webhooks/s3?nodeId=${encodeURIComponent(nodeId)}`;
}

const STORAGE_HAS_DATA_MESSAGE =
  "Không thể xóa Node đang có dữ liệu hoặc object chưa dọn dẹp. Vui lòng di chuyển dữ liệu trước khi xóa.";

export function getStorageErrorMessage(error: unknown): string {
  const code = (error as { response?: { data?: { code?: string } } } | null)
    ?.response?.data?.code;
  if (getHttpStatusCode(error) === 409 && code?.includes("DATA")) {
    return STORAGE_HAS_DATA_MESSAGE;
  }

  return extractApiErrorMessage(error, {
    nullishFallback: "Đã xảy ra lỗi không xác định",
    fallback: "Đã xảy ra lỗi khi thao tác với hệ thống lưu trữ.",
    codeMessages: {
      STORAGE_NODE_HAS_DATA: STORAGE_HAS_DATA_MESSAGE,
      STORAGE_NODE_ID_EXISTS:
        "Mã Node lưu trữ (ID) đã tồn tại trong hệ thống.",
      STORAGE_NODE_UNREACHABLE:
        "Không thể kết nối đến S3 endpoint hoặc bucket không hợp lệ. Vui lòng kiểm tra lại thông số.",
      STORAGE_NODE_NOT_FOUND: "Không tìm thấy Node lưu trữ được chỉ định.",
    },
    statusMessages: {
      502: "Không thể kết nối đến S3 endpoint hoặc bucket không hợp lệ. Vui lòng kiểm tra lại thông số.",
      404: "Không tìm thấy Node lưu trữ được chỉ định.",
    },
    preferStatusForCodes: [502, 404],
  });
}

export class StorageAdminService implements StorageAdminServiceContract {
  async list(query?: StorageNodeListQuery): Promise<StorageNodeListRes> {
    const response = await apiClient.get<StorageNodeListRes>(
      "/admin/storage-nodes",
      {
        params: query,
      },
    );
    return response.data;
  }

  async create(input: CreateStorageNodeInput): Promise<StorageNode> {
    const response = await apiClient.post<StorageNode>(
      "/admin/storage-nodes",
      input,
    );
    return response.data;
  }

  async update(
    id: string,
    input: UpdateStorageNodeInput,
  ): Promise<StorageNode> {
    const response = await apiClient.patch<StorageNode>(
      `/admin/storage-nodes/${id}`,
      input,
    );
    return response.data;
  }

  async remove(id: string): Promise<void> {
    await apiClient.delete(`/admin/storage-nodes/${id}`);
  }

  async healthCheck(id: string): Promise<StorageNodeHealthRes> {
    const response = await apiClient.post<StorageNodeHealthRes>(
      `/admin/storage-nodes/${id}/health-check`,
    );
    return response.data;
  }
}

export const storageAdminService = new StorageAdminService();

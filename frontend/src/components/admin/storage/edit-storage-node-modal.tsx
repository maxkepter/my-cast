"use client";

import React, { useState } from "react";
import { AlertCircle, Loader2, SquarePen } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import {
  StorageNodeQuotaFields,
  StorageNodeS3Fields,
} from "@/components/admin/storage/storage-node-s3-fields";
import {
  StorageNode,
  StorageQuotaUnit,
  UpdateStorageNodeInput,
} from "@/types/storage-admin";
import {
  getStorageErrorMessage,
  storageAdminService,
  toQuotaBytes,
} from "@/services/storage-admin.service";

interface EditStorageNodeModalProps {
  isOpen: boolean;
  node: StorageNode | null;
  onClose: () => void;
  onSuccess: (updatedNode: StorageNode) => void;
}

interface EditFormProps {
  node: StorageNode;
  onClose: () => void;
  onSuccess: (updatedNode: StorageNode) => void;
}

function EditStorageNodeForm({ node, onClose, onSuccess }: EditFormProps) {
  const tbBytes = 1024 * 1024 * 1024 * 1024;
  const gbBytes = 1024 * 1024 * 1024;
  const bytes = node.quotaBytes || 0;
  const initialIsTb = bytes >= tbBytes && bytes % tbBytes === 0;

  const [quotaValue, setQuotaValue] = useState<number>(
    initialIsTb ? bytes / tbBytes : Math.max(1, Math.round(bytes / gbBytes)),
  );
  const [quotaUnit, setQuotaUnit] = useState<StorageQuotaUnit>(
    initialIsTb ? "TB" : "GB",
  );
  const [isActive, setIsActive] = useState(node.isActive);

  // Optional S3 updates
  const [endpoint, setEndpoint] = useState(node.endpoint || "");
  const [region, setRegion] = useState(node.region || "us-east-1");
  const [bucket, setBucket] = useState(node.bucket || "");
  const [forcePathStyle, setForcePathStyle] = useState(true);
  const [isForcePathStyleChanged, setIsForcePathStyleChanged] = useState(false);
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    if (isSubmitting) return;
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (quotaValue <= 0) {
      setError("Hạn mức dung lượng (Quota) phải lớn hơn 0.");
      return;
    }

    try {
      setIsSubmitting(true);
      const quotaBytes = toQuotaBytes(quotaValue, quotaUnit);

      const payload: UpdateStorageNodeInput = {};

      if (quotaBytes !== node.quotaBytes) {
        payload.quotaBytes = quotaBytes;
      }

      if (isActive !== node.isActive) {
        payload.isActive = isActive;
      }

      const trimmedEndpoint = endpoint.trim();
      if (trimmedEndpoint && trimmedEndpoint !== (node.endpoint || "")) {
        payload.endpoint = trimmedEndpoint;
      }

      const trimmedRegion = region.trim();
      if (trimmedRegion && trimmedRegion !== (node.region || "")) {
        payload.region = trimmedRegion;
      }

      const trimmedBucket = bucket.trim();
      if (trimmedBucket && trimmedBucket !== (node.bucket || "")) {
        payload.bucket = trimmedBucket;
      }

      if (isForcePathStyleChanged) {
        payload.forcePathStyle = forcePathStyle;
      }

      if (accessKeyId.trim()) {
        payload.accessKeyId = accessKeyId.trim();
      }
      if (secretAccessKey.trim()) {
        payload.secretAccessKey = secretAccessKey.trim();
      }

      if (Object.keys(payload).length === 0) {
        handleClose();
        return;
      }

      const updated = await storageAdminService.update(node.nodeId, payload);
      onSuccess(updated);
    } catch (err: unknown) {
      setError(getStorageErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={handleClose}
      title="Chỉnh Sửa Storage Node"
      subtitle={`Cập nhật cấu hình và hạn mức cho: ${node.nodeId}`}
      size="2xl"
      closeDisabled={isSubmitting}
      headerIcon={
        <div className="w-8 h-8 rounded-lg bg-[#9bf73c]/10 text-[#9bf73c] flex items-center justify-center">
          <SquarePen className="w-4 h-4" aria-hidden="true" />
        </div>
      }
    >
      <div className="space-y-5">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl text-xs text-[#ff5c5c] flex items-start gap-2"
          >
            <AlertCircle
              className="w-4 h-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="flex-1 font-medium">{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Nhóm 1: Quota & Trạng thái */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9bf73c] mb-3 flex items-center gap-1.5">
              <span>1. Thông số & Hạn mức</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#8a8a8a] mb-1">
                  Mã Node ID (Không thể sửa)
                </label>
                <input
                  type="text"
                  disabled
                  value={node.nodeId}
                  className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252]/40 rounded-lg text-sm font-mono text-[#8a8a8a] cursor-not-allowed opacity-80"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#8a8a8a] mb-1">
                  Tên Cụm Lưu Trữ
                </label>
                <input
                  type="text"
                  disabled
                  value={node.name}
                  className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252]/40 rounded-lg text-sm text-[#8a8a8a] cursor-not-allowed opacity-80"
                />
              </div>

              <StorageNodeQuotaFields
                quotaValue={quotaValue}
                onQuotaValueChange={setQuotaValue}
                quotaUnit={quotaUnit}
                onQuotaUnitChange={setQuotaUnit}
                isActive={isActive}
                onIsActiveChange={setIsActive}
                quotaLabel="Hạn mức Quota Mới"
                activeLabel="Kích hoạt hoạt động (Active)"
              />
            </div>
          </div>

          {/* Nhóm 2: Cập nhật thông số S3 (Tùy chọn) */}
          <StorageNodeS3Fields
            sectionTitle="2. Cấu hình Kết nối S3 (Tùy chọn cập nhật)"
            endpoint={endpoint}
            onEndpointChange={setEndpoint}
            bucket={bucket}
            onBucketChange={setBucket}
            region={region}
            onRegionChange={setRegion}
            accessKeyId={accessKeyId}
            onAccessKeyIdChange={setAccessKeyId}
            accessKeyLabel="Access Key ID Mới (Bỏ trống nếu giữ nguyên)"
            accessKeyPlaceholder="Giữ nguyên access key hiện tại"
            secretAccessKey={secretAccessKey}
            onSecretAccessKeyChange={setSecretAccessKey}
            secretAccessKeyLabel="Secret Access Key Mới (Bỏ trống nếu giữ nguyên)"
            secretAccessKeyPlaceholder="Giữ nguyên secret key hiện tại"
            forcePathStyle={forcePathStyle}
            onForcePathStyleChange={(checked) => {
              setForcePathStyle(checked);
              setIsForcePathStyleChanged(true);
            }}
            forcePathStyleHint="(Bật cho MinIO / Local, Tắt cho AWS S3 tiêu chuẩn)"
          />

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#525252]/60">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="px-4 py-2 bg-[#3d3d3d] hover:bg-[#525252] text-[#ececec] text-sm font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#9bf73c] hover:bg-[#b6fa6b] text-[#1c1c1c] text-sm font-semibold rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSubmitting && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              <span>{isSubmitting ? "Đang lưu..." : "Lưu Thay Đổi"}</span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

export function EditStorageNodeModal({
  isOpen,
  node,
  onClose,
  onSuccess,
}: EditStorageNodeModalProps) {
  if (!isOpen || !node) return null;

  return (
    <EditStorageNodeForm
      key={node.nodeId}
      node={node}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

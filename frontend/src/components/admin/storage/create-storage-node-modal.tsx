"use client";

import React, { useState } from "react";
import { AlertCircle, Loader2, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import {
  StorageNodeQuotaFields,
  StorageNodeS3Fields,
} from "@/components/admin/storage/storage-node-s3-fields";
import {
  CreateStorageNodeInput,
  StorageNode,
  StorageQuotaUnit,
} from "@/types/storage-admin";
import {
  getStorageErrorMessage,
  storageAdminService,
  toQuotaBytes,
} from "@/services/storage-admin.service";

interface CreateStorageNodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (node: StorageNode) => void;
}

export function CreateStorageNodeModal({
  isOpen,
  onClose,
  onSuccess,
}: CreateStorageNodeModalProps) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [quotaValue, setQuotaValue] = useState<number>(100);
  const [quotaUnit, setQuotaUnit] = useState<StorageQuotaUnit>("GB");
  const [isActive, setIsActive] = useState(true);

  // Group 2: S3 Config
  const [endpoint, setEndpoint] = useState("http://localhost:9000");
  const [region, setRegion] = useState("us-east-1");
  const [bucket, setBucket] = useState("my-cast");
  const [forcePathStyle, setForcePathStyle] = useState(true);
  const [accessKeyId, setAccessKeyId] = useState("");
  const [secretAccessKey, setSecretAccessKey] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setId("");
    setName("");
    setQuotaValue(100);
    setQuotaUnit("GB");
    setIsActive(true);
    setEndpoint("http://localhost:9000");
    setRegion("us-east-1");
    setBucket("my-cast");
    setForcePathStyle(true);
    setAccessKeyId("");
    setSecretAccessKey("");
    setError(null);
  };

  const handleClose = () => {
    if (isSubmitting) return;
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanId = id.trim();
    if (!cleanId) {
      setError("Mã Node lưu trữ (ID) là bắt buộc.");
      return;
    }
    if (!/^[a-z0-9-_]+$/.test(cleanId)) {
      setError(
        "Mã Node chỉ được chứa chữ thường, số, dấu gạch ngang (-) hoặc gạch dưới (_).",
      );
      return;
    }
    if (!name.trim()) {
      setError("Tên mô tả cụm lưu trữ là bắt buộc.");
      return;
    }
    if (quotaValue <= 0) {
      setError("Hạn mức dung lượng (Quota) phải lớn hơn 0.");
      return;
    }
    if (!endpoint.trim()) {
      setError("S3 Endpoint URL là bắt buộc.");
      return;
    }
    if (!bucket.trim()) {
      setError("Tên Bucket là bắt buộc.");
      return;
    }
    if (!accessKeyId.trim() || !secretAccessKey.trim()) {
      setError("Access Key ID và Secret Access Key là bắt buộc.");
      return;
    }

    try {
      setIsSubmitting(true);
      const quotaBytes = toQuotaBytes(quotaValue, quotaUnit);

      const payload: CreateStorageNodeInput = {
        id: cleanId,
        name: name.trim(),
        endpoint: endpoint.trim(),
        region: region.trim() || "us-east-1",
        bucket: bucket.trim(),
        forcePathStyle,
        accessKeyId: accessKeyId.trim(),
        secretAccessKey: secretAccessKey.trim(),
        quotaBytes,
        isActive,
      };

      const newNode = await storageAdminService.create(payload);
      resetForm();
      onSuccess(newNode);
    } catch (err: unknown) {
      setError(getStorageErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Thêm Storage Node Mới"
      subtitle="Đăng ký cụm S3/MinIO lưu trữ đa phương tiện"
      size="2xl"
      closeDisabled={isSubmitting}
      headerIcon={
        <div className="w-8 h-8 rounded-lg bg-[#9bf73c]/10 text-[#9bf73c] flex items-center justify-center">
          <Plus className="w-4 h-4" strokeWidth={2.5} aria-hidden="true" />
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
          {/* Nhóm 1: Định danh & Quota */}
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9bf73c] mb-3 flex items-center gap-1.5">
              <span>1. Định danh & Hạn mức</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
                  Mã Node ID <span className="text-[#ff5c5c]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                  placeholder="e.g. minio-primary-01"
                  className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm font-mono text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
                  Tên Mô Tả <span className="text-[#ff5c5c]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Cụm MinIO Chính Local"
                  className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
                />
              </div>

              <StorageNodeQuotaFields
                quotaValue={quotaValue}
                onQuotaValueChange={setQuotaValue}
                quotaUnit={quotaUnit}
                onQuotaUnitChange={setQuotaUnit}
                isActive={isActive}
                onIsActiveChange={setIsActive}
              />
            </div>
          </div>

          {/* Nhóm 2: Cấu hình S3 */}
          <StorageNodeS3Fields
            sectionTitle="2. Cấu hình Kết nối S3 & Bucket"
            required
            endpoint={endpoint}
            onEndpointChange={setEndpoint}
            endpointPlaceholder="http://localhost:9000 hoặc https://s3.ap-southeast-1.amazonaws.com"
            bucket={bucket}
            onBucketChange={setBucket}
            bucketPlaceholder="my-cast"
            region={region}
            onRegionChange={setRegion}
            regionPlaceholder="us-east-1"
            accessKeyId={accessKeyId}
            onAccessKeyIdChange={setAccessKeyId}
            accessKeyPlaceholder="minioadmin hoặc AWS Access Key"
            secretAccessKey={secretAccessKey}
            onSecretAccessKeyChange={setSecretAccessKey}
            secretAccessKeyPlaceholder="Khóa bí mật S3"
            forcePathStyle={forcePathStyle}
            onForcePathStyleChange={setForcePathStyle}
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
              <span>
                {isSubmitting ? "Đang kiểm tra & Lưu..." : "Xác nhận tạo Node"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

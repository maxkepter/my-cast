"use client";

import React, { useState } from "react";
import { AlertCircle, AlertTriangle, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { StorageNode } from "@/types/storage-admin";
import {
  getStorageErrorMessage,
  storageAdminService,
} from "@/services/storage-admin.service";

interface DeleteStorageNodeDialogProps {
  isOpen: boolean;
  node: StorageNode | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function DeleteStorageNodeDialog({
  isOpen,
  node,
  onClose,
  onSuccess,
}: DeleteStorageNodeDialogProps) {
  const [confirmId, setConfirmId] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !node) return null;

  const isConfirmed = confirmId.trim() === node.nodeId;

  const handleClose = () => {
    if (isDeleting) return;
    setConfirmId("");
    setError(null);
    onClose();
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmed) return;

    try {
      setIsDeleting(true);
      setError(null);
      await storageAdminService.remove(node.nodeId);
      setConfirmId("");
      onSuccess();
    } catch (err: unknown) {
      setError(getStorageErrorMessage(err));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Xác Nhận Xóa Storage Node"
      subtitle="Thao tác nguy hiểm không thể hoàn tác"
      size="lg"
      tone="danger"
      role="alertdialog"
      closeDisabled={isDeleting}
      headerIcon={
        <div className="w-9 h-9 rounded-xl bg-[#ff5c5c]/10 text-[#ff5c5c] flex items-center justify-center">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#ff5c5c]/10 border border-[#ff5c5c]/40 rounded-xl text-xs text-[#ff5c5c] flex items-start gap-2.5"
          >
            <AlertCircle
              className="w-4 h-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span className="flex-1 font-medium leading-relaxed">{error}</span>
          </div>
        )}

        <form onSubmit={handleDelete} className="space-y-4">
          <div className="bg-[#1c1c1c] p-4 rounded-xl border border-[#525252]/40 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-[#8a8a8a]">Tên cụm lưu trữ:</span>
              <span className="font-semibold text-[#ececec]">{node.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8a8a8a]">Node ID:</span>
              <span className="font-mono text-[#9bf73c] font-medium">
                {node.nodeId}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8a8a8a]">Bucket:</span>
              <span className="text-[#ececec]">{node.bucket}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8a8a8a]">Dữ liệu hiện tại:</span>
              <span
                className={
                  node.usedBytes > 0
                    ? "text-[#ff5c5c] font-semibold"
                    : "text-[#9bf73c]"
                }
              >
                {node.usedBytes > 0
                  ? `${node.usedBytes} Bytes (Đang có file)`
                  : "0 Bytes (Trống)"}
              </span>
            </div>
          </div>

          <p className="text-xs text-[#d4d4d4] leading-relaxed">
            Hành động này sẽ xóa vĩnh viễn cấu hình Node khỏi cụm phân phối lưu
            trữ MyCast. Nếu Node này đang lưu trữ các phân đoạn video/audio,
            backend sẽ từ chối xóa để bảo toàn dữ liệu.
          </p>

          <div>
            <label className="block text-xs font-medium text-[#d4d4d4] mb-1.5">
              Để xác nhận, vui lòng nhập chính xác mã{" "}
              <span className="font-mono text-[#ff5c5c] font-bold">
                {node.nodeId}
              </span>
              :
            </label>
            <input
              type="text"
              value={confirmId}
              onChange={(e) => setConfirmId(e.target.value)}
              placeholder={node.nodeId}
              autoFocus
              className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm font-mono text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#ff5c5c] focus:ring-1 focus:ring-[#ff5c5c]"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#525252]/60">
            <button
              type="button"
              onClick={handleClose}
              disabled={isDeleting}
              className="px-4 py-2 bg-[#3d3d3d] hover:bg-[#525252] text-[#ececec] text-sm font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              disabled={!isConfirmed || isDeleting}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#ff5c5c] hover:bg-[#ff5c5c]/85 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isDeleting && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              <span>{isDeleting ? "Đang xóa..." : "Xóa Vĩnh Viễn"}</span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

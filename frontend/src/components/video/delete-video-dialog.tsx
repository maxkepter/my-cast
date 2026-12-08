"use client";

import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";

export interface DeleteVideoDialogProps {
  videoId: string;
  videoTitle?: string;
  isOpen: boolean;
  onClose: () => void;
  onDeleted?: (videoId: string) => void;
}

function DeleteVideoDialogContent({
  videoId,
  videoTitle = "video này",
  onClose,
  onDeleted,
}: Omit<DeleteVideoDialogProps, "isOpen">) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await videoService.deleteVideo(videoId);
      onDeleted?.(videoId);
      onClose();
    } catch (err: unknown) {
      setError(extractVideoErrorMessage(err, "Xóa video thất bại"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ConfirmDialog
      isOpen={true}
      onClose={onClose}
      onConfirm={handleDelete}
      title="Xóa video vĩnh viễn?"
      subtitle="Hành động này không thể hoàn tác"
      headerIcon={
        <div className="w-10 h-10 rounded-full bg-[#ff5c5c]/10 text-[#ff5c5c] flex items-center justify-center shrink-0">
          <Trash2 className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      description={
        <span>
          Bạn có chắc chắn muốn xóa video{" "}
          <span className="font-semibold text-[#ececec]">
            &quot;{videoTitle}&quot;
          </span>
          ? Toàn bộ lượt tương tác, bình luận và liên kết danh sách phát sẽ bị
          dọn dẹp.
        </span>
      }
      confirmLabel="Xóa vĩnh viễn"
      loadingLabel="Đang xóa..."
      cancelLabel="Hủy"
      tone="danger"
      isConfirming={deleting}
      error={error}
    />
  );
}

export function DeleteVideoDialog({
  videoId,
  videoTitle,
  isOpen,
  onClose,
  onDeleted,
}: DeleteVideoDialogProps) {
  if (!isOpen) return null;

  return (
    <DeleteVideoDialogContent
      key={videoId}
      videoId={videoId}
      videoTitle={videoTitle}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

"use client";

import React, { useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { PlaylistRes } from "@/types/playlist";

export interface DeletePlaylistDialogProps {
  isOpen: boolean;
  playlist: PlaylistRes | null;
  onClose: () => void;
  onDeleted?: (playlistId: string) => void;
}

function DeletePlaylistDialogContent({
  playlist,
  onClose,
  onDeleted,
}: {
  playlist: PlaylistRes;
  onClose: () => void;
  onDeleted?: (playlistId: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await videoService.deletePlaylist(playlist.playlistId);
      onDeleted?.(playlist.playlistId);
      onClose();
    } catch (err) {
      setError(extractVideoErrorMessage(err, "Xóa danh sách phát thất bại."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ConfirmDialog
      isOpen={true}
      onClose={onClose}
      onConfirm={handleDelete}
      title="Xóa danh sách phát"
      description={
        <span>
          Bạn có chắc chắn muốn xóa danh sách phát{" "}
          <span className="font-bold text-[#ececec]">
            &ldquo;{playlist.playlistName}&rdquo;
          </span>
          ? Các video bên trong danh sách phát sẽ không bị xóa.
        </span>
      }
      confirmLabel="Xóa danh sách"
      loadingLabel="Đang xóa..."
      cancelLabel="Hủy"
      tone="danger"
      isConfirming={deleting}
      error={error}
    />
  );
}

export function DeletePlaylistDialog({
  isOpen,
  playlist,
  onClose,
  onDeleted,
}: DeletePlaylistDialogProps) {
  if (!isOpen || !playlist) return null;

  return (
    <DeletePlaylistDialogContent
      key={playlist.playlistId}
      playlist={playlist}
      onClose={onClose}
      onDeleted={onDeleted}
    />
  );
}

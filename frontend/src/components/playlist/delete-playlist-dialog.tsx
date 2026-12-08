"use client";

import React, { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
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

export function DeletePlaylistDialog({
  isOpen,
  playlist,
  onClose,
  onDeleted,
}: DeletePlaylistDialogProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !playlist) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-[#2d2d2d] border border-[#525252] rounded-2xl p-6 shadow-2xl relative text-[#ececec]"
        role="dialog"
        aria-modal="true"
        aria-label="Xác nhận xóa danh sách phát"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#525252]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#ff5c5c]" />
            <h3 className="text-lg font-bold text-[#ececec]">
              Xóa danh sách phát
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8a8a8a] hover:text-[#ececec] transition-colors p-1 rounded-lg hover:bg-[#3d3d3d] cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="mt-4 text-sm text-[#d4d4d4] leading-relaxed">
          Bạn có chắc chắn muốn xóa danh sách phát{" "}
          <span className="font-bold text-[#ececec]">
            &ldquo;{playlist.playlistName}&rdquo;
          </span>
          ? Các video bên trong danh sách phát sẽ không bị xóa.
        </p>

        {error && (
          <div className="mt-3 p-3 bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl text-xs text-[#ff5c5c]">
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-[#525252]">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="px-4 py-2 text-xs font-semibold text-[#8a8a8a] hover:text-[#ececec] rounded-xl hover:bg-[#3d3d3d] transition-all cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="px-5 py-2 text-xs font-bold bg-[#ff5c5c] text-[#1c1c1c] rounded-xl hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
          >
            {deleting ? "Đang xóa..." : "Xóa danh sách"}
          </button>
        </div>
      </div>
    </div>
  );
}

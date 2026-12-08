"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import {
  PlaylistRes,
  PlaylistVisibility,
  UpdatePlaylistReq,
} from "@/types/playlist";

export interface EditPlaylistDialogProps {
  isOpen: boolean;
  playlist: PlaylistRes | null;
  onClose: () => void;
  onUpdated?: (playlist: PlaylistRes) => void;
}

interface EditPlaylistFormProps {
  playlist: PlaylistRes;
  onClose: () => void;
  onUpdated?: (playlist: PlaylistRes) => void;
}

function EditPlaylistForm({
  playlist,
  onClose,
  onUpdated,
}: EditPlaylistFormProps) {
  const [playlistName, setPlaylistName] = useState(
    playlist.playlistName ?? "",
  );
  const [playlistDescription, setPlaylistDescription] = useState(
    playlist.playlistDescription ?? "",
  );
  const [visibility, setVisibility] = useState<PlaylistVisibility>(
    playlist.visibility ?? "PUBLIC",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlistName.trim() || submitting) return;

    setSubmitting(true);
    setError(null);

    const payload: UpdatePlaylistReq = {
      playlistName: playlistName.trim(),
      playlistDescription: playlistDescription.trim(),
      visibility,
    };

    try {
      const updated = await videoService.updatePlaylist(
        playlist.playlistId,
        payload,
      );
      onUpdated?.(updated);
      onClose();
    } catch (err) {
      setError(
        extractVideoErrorMessage(err, "Cập nhật danh sách phát thất bại."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div
        className="w-full max-w-md bg-[#2d2d2d] border border-[#525252] rounded-2xl p-6 shadow-2xl relative text-[#ececec]"
        role="dialog"
        aria-modal="true"
        aria-label="Chỉnh sửa danh sách phát"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#525252]">
          <h3 className="text-lg font-bold text-[#ececec]">
            Chỉnh sửa danh sách phát
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[#8a8a8a] hover:text-[#ececec] transition-colors p-1 rounded-lg hover:bg-[#3d3d3d] cursor-pointer"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl text-xs text-[#ff5c5c]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
              Tên danh sách phát <span className="text-[#ff5c5c]">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={playlistName}
              onChange={(e) => setPlaylistName(e.target.value)}
              className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
              Mô tả (tùy chọn)
            </label>
            <textarea
              rows={3}
              value={playlistDescription}
              onChange={(e) => setPlaylistDescription(e.target.value)}
              className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c] resize-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
              Quyền riêng tư
            </label>
            <select
              value={visibility}
              onChange={(e) =>
                setVisibility(e.target.value as PlaylistVisibility)
              }
              className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c]"
            >
              <option value="PUBLIC">
                Công khai (Mọi người đều có thể tìm và xem)
              </option>
              <option value="UNLISTED">
                Không công khai (Chỉ người có link mới xem được)
              </option>
              <option value="PRIVATE">
                Riêng tư (Chỉ bạn mới có quyền xem)
              </option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#525252]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#8a8a8a] hover:text-[#ececec] rounded-xl hover:bg-[#3d3d3d] transition-all cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || !playlistName.trim()}
              className="px-5 py-2 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] disabled:opacity-50 transition-all cursor-pointer"
            >
              {submitting ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function EditPlaylistDialog({
  isOpen,
  playlist,
  onClose,
  onUpdated,
}: EditPlaylistDialogProps) {
  if (!isOpen || !playlist) return null;

  return (
    <EditPlaylistForm
      key={playlist.playlistId}
      playlist={playlist}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

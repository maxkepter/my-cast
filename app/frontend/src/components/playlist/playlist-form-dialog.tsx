"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import {
  CreatePlaylistReq,
  PlaylistRes,
  PlaylistVisibility,
  UpdatePlaylistReq,
} from "@/types/playlist";

export interface PlaylistFormDialogProps {
  mode: "create" | "edit";
  isOpen: boolean;
  playlist?: PlaylistRes | null;
  onClose: () => void;
  onSuccess?: (playlist: PlaylistRes) => void;
}

interface PlaylistFormContentProps {
  mode: "create" | "edit";
  playlist?: PlaylistRes | null;
  onClose: () => void;
  onSuccess?: (playlist: PlaylistRes) => void;
}

function PlaylistFormContent({
  mode,
  playlist,
  onClose,
  onSuccess,
}: PlaylistFormContentProps) {
  const isEdit = mode === "edit" && Boolean(playlist);

  const [playlistName, setPlaylistName] = useState(
    isEdit ? (playlist?.playlistName ?? "") : "",
  );
  const [playlistDescription, setPlaylistDescription] = useState(
    isEdit ? (playlist?.playlistDescription ?? "") : "",
  );
  const [visibility, setVisibility] = useState<PlaylistVisibility>(
    isEdit ? (playlist?.visibility ?? "PUBLIC") : "PUBLIC",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const title = isEdit ? "Chỉnh sửa danh sách phát" : "Tạo danh sách phát mới";
  const submitLabel = isEdit ? "Lưu thay đổi" : "Tạo danh sách";
  const loadingLabel = isEdit ? "Đang lưu..." : "Đang tạo...";
  const errorFallback = isEdit
    ? "Cập nhật danh sách phát thất bại."
    : "Tạo danh sách phát thất bại.";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playlistName.trim() || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      let saved: PlaylistRes;
      if (isEdit && playlist) {
        const payload: UpdatePlaylistReq = {
          playlistName: playlistName.trim(),
          playlistDescription: playlistDescription.trim(),
          visibility,
        };
        saved = await videoService.updatePlaylist(playlist.playlistId, payload);
      } else {
        const payload: CreatePlaylistReq = {
          playlistName: playlistName.trim(),
          playlistDescription: playlistDescription.trim() || undefined,
          visibility,
        };
        saved = await videoService.createPlaylist(payload);
      }

      onSuccess?.(saved);
      onClose();
    } catch (err: unknown) {
      setError(extractVideoErrorMessage(err, errorFallback));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={title}
      ariaLabel={title}
      size="md"
      closeDisabled={submitting}
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl text-xs text-[#ff5c5c]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
              Tên danh sách phát <span className="text-[#ff5c5c]">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder={
                isEdit ? undefined : "Ví dụ: Khóa học NestJS & Microservices"
              }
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
              placeholder={
                isEdit
                  ? undefined
                  : "Giới thiệu nội dung của danh sách phát này..."
              }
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
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-[#8a8a8a] hover:text-[#ececec] rounded-xl hover:bg-[#3d3d3d] transition-all cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting || !playlistName.trim()}
              className="px-5 py-2 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] disabled:opacity-50 transition-all cursor-pointer"
            >
              {submitting ? loadingLabel : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

export function PlaylistFormDialog({
  mode,
  isOpen,
  playlist,
  onClose,
  onSuccess,
}: PlaylistFormDialogProps) {
  if (!isOpen) return null;
  if (mode === "edit" && !playlist) return null;

  const formKey =
    mode === "edit" && playlist ? `edit-${playlist.playlistId}` : "create";

  return (
    <PlaylistFormContent
      key={formKey}
      mode={mode}
      playlist={playlist}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

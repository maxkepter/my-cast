"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/modal";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { UpdateVideoReq, VideoRes, VideoVisibility } from "@/types/video";

export interface EditVideoModalProps {
  video: VideoRes;
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: (updated: VideoRes) => void;
}

function EditVideoModalContent({
  video,
  onClose,
  onUpdated,
}: Omit<EditVideoModalProps, "isOpen">) {
  const [title, setTitle] = useState(video.title);
  const [description, setDescription] = useState(video.description || "");
  const [visibility, setVisibility] = useState<VideoVisibility>(
    video.config?.visibility || "PUBLIC",
  );
  const [allowComments, setAllowComments] = useState(
    video.config?.allowComments ?? true,
  );
  const [scheduleAt, setScheduleAt] = useState(
    video.config?.scheduledAt
      ? new Date(video.config.scheduledAt).toISOString().slice(0, 16)
      : "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;

    if (visibility === "SCHEDULED" && !scheduleAt) {
      setError(
        "Vui lòng chọn thời gian phát sóng dự kiến cho chế độ lên lịch.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    const payload: UpdateVideoReq = {
      title: title.trim(),
      description: description.trim(),
      visibility,
      allowComments,
      scheduleAt:
        visibility === "SCHEDULED" && scheduleAt
          ? new Date(scheduleAt).toISOString()
          : null,
    };

    try {
      const updated = await videoService.updateVideo(video.videoId, payload);
      onUpdated?.(updated);
      onClose();
    } catch (err: unknown) {
      setError(extractVideoErrorMessage(err, "Cập nhật video thất bại"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title="Chỉnh sửa chi tiết video"
      ariaLabel="Chỉnh sửa chi tiết video"
      size="lg"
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
          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
              Tiêu đề video <span className="text-[#ff5c5c]">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c]"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
              Mô tả
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c] resize-none"
            />
          </div>

          {/* Visibility Dropdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
                Chế độ hiển thị
              </label>
              <select
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as VideoVisibility)
                }
                className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c]"
              >
                <option value="PUBLIC">Công khai (Public)</option>
                <option value="UNLISTED">Không công khai (Unlisted)</option>
                <option value="PRIVATE">Riêng tư (Private)</option>
                <option value="SCHEDULED">Lên lịch phát (Scheduled)</option>
              </select>
            </div>

            {/* Scheduled Date Picker */}
            {visibility === "SCHEDULED" && (
              <div>
                <label className="block text-xs font-semibold text-[#8a8a8a] mb-1.5">
                  Thời gian phát sóng
                </label>
                <input
                  type="datetime-local"
                  value={scheduleAt}
                  onChange={(e) => setScheduleAt(e.target.value)}
                  className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-sm text-[#ececec] outline-hidden focus:border-[#9bf73c]"
                />
              </div>
            )}
          </div>

          {/* Allow Comments Switch */}
          <div className="flex items-center justify-between p-3 bg-[#1c1c1c] border border-[#3d3d3d] rounded-xl">
            <span className="text-xs font-semibold text-[#d4d4d4]">
              Cho phép bình luận trên video
            </span>
            <input
              type="checkbox"
              checked={allowComments}
              onChange={(e) => setAllowComments(e.target.checked)}
              className="w-4 h-4 accent-[#9bf73c] cursor-pointer"
            />
          </div>

          {/* Action buttons */}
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
              disabled={submitting || !title.trim()}
              className="px-5 py-2 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#b6fa6b] disabled:opacity-50 transition-all cursor-pointer"
            >
              {submitting ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

export function EditVideoModal({
  video,
  isOpen,
  onClose,
  onUpdated,
}: EditVideoModalProps) {
  if (!isOpen) return null;

  return (
    <EditVideoModalContent
      key={video.videoId}
      video={video}
      onClose={onClose}
      onUpdated={onUpdated}
    />
  );
}

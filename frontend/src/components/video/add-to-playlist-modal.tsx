"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, Plus, X } from "lucide-react";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { PlaylistRes, PlaylistVisibility } from "@/types/playlist";

export interface AddToPlaylistModalProps {
  videoId: string;
  isOpen: boolean;
  onClose: () => void;
  onAdded?: (playlistId: string) => void;
  onRemoved?: (playlistId: string) => void;
}

export function AddToPlaylistModal({
  videoId,
  isOpen,
  onClose,
  onAdded,
  onRemoved,
}: AddToPlaylistModalProps) {
  if (!isOpen) return null;

  return (
    <AddToPlaylistModalContent
      key={videoId}
      videoId={videoId}
      onClose={onClose}
      onAdded={onAdded}
      onRemoved={onRemoved}
    />
  );
}

function AddToPlaylistModalContent({
  videoId,
  onClose,
  onAdded,
  onRemoved,
}: Omit<AddToPlaylistModalProps, "isOpen">) {
  const [playlists, setPlaylists] = useState<PlaylistRes[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [newVisibility, setNewVisibility] =
    useState<PlaylistVisibility>("PUBLIC");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    videoService
      .getMyPlaylists(1, 50)
      .then((res) => {
        if (!isMounted) return;
        setPlaylists(res.data);
        setError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        setError(
          extractVideoErrorMessage(err, "Không thể tải danh sách phát."),
        );
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleTogglePlaylist = async (playlist: PlaylistRes) => {
    if (workingId) return;
    const isAlreadyIn = playlist.videos.some((v) => v.videoId === videoId);
    setWorkingId(playlist.playlistId);
    setError(null);

    try {
      const updated = isAlreadyIn
        ? await videoService.removeVideoFromPlaylist(
            playlist.playlistId,
            videoId,
          )
        : await videoService.addVideoToPlaylist(playlist.playlistId, videoId);

      setPlaylists((prev) =>
        prev.map((p) =>
          p.playlistId === playlist.playlistId ? updated : p,
        ),
      );

      if (isAlreadyIn) {
        onRemoved?.(playlist.playlistId);
      } else {
        onAdded?.(playlist.playlistId);
      }
    } catch (err) {
      setError(
        extractVideoErrorMessage(
          err,
          isAlreadyIn
            ? "Không thể gỡ video khỏi danh sách phát."
            : "Không thể thêm video vào danh sách phát.",
        ),
      );
    } finally {
      setWorkingId(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlaylistName.trim() || creating) return;

    setCreating(true);
    setError(null);
    try {
      const created = await videoService.createPlaylist({
        playlistName: newPlaylistName.trim(),
        visibility: newVisibility,
      });
      const updated = await videoService.addVideoToPlaylist(
        created.playlistId,
        videoId,
      );
      setPlaylists((prev) => [updated, ...prev]);
      setNewPlaylistName("");
      setNewVisibility("PUBLIC");
      setShowCreateForm(false);
      onAdded?.(created.playlistId);
    } catch (err) {
      setError(
        extractVideoErrorMessage(
          err,
          "Không thể tạo hoặc lưu vào danh sách phát.",
        ),
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div
        className="w-full max-w-sm bg-[#2d2d2d] border border-[#525252] rounded-2xl p-6 shadow-2xl relative text-[#ececec]"
        role="dialog"
        aria-modal="true"
        aria-label="Lưu vào danh sách phát"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#525252]">
          <h3 className="text-lg font-bold text-[#ececec]">
            Lưu vào danh sách phát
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
          <div className="mt-3 p-2.5 bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl text-xs text-[#ff5c5c]">
            {error}
          </div>
        )}

        <div className="mt-4 max-h-60 overflow-y-auto space-y-2 pr-1">
          {loading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#8a8a8a]">
              <Loader2 className="w-4 h-4 animate-spin text-[#9bf73c]" />
              <span>Đang tải danh sách...</span>
            </div>
          ) : playlists.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#8a8a8a]">
              Bạn chưa có danh sách phát nào.
            </div>
          ) : (
            playlists.map((playlist) => {
              const isAdded = playlist.videos.some(
                (v) => v.videoId === videoId,
              );
              const isWorking = workingId === playlist.playlistId;
              const count = playlist.videoCount ?? playlist.videos.length;

              return (
                <button
                  key={playlist.playlistId}
                  type="button"
                  disabled={Boolean(workingId)}
                  onClick={() => handleTogglePlaylist(playlist)}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer select-none text-left ${
                    isAdded
                      ? "bg-[#9bf73c]/10 border-[#9bf73c]/40 text-[#9bf73c]"
                      : "bg-[#1c1c1c] border-[#3d3d3d] hover:border-[#525252] text-[#d4d4d4]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-4 h-4 rounded-sm flex items-center justify-center border shrink-0 transition-colors ${
                        isAdded
                          ? "bg-[#9bf73c] border-[#9bf73c]"
                          : "border-[#525252] bg-transparent"
                      }`}
                    >
                      {isAdded && (
                        <Check className="w-3 h-3 text-[#1c1c1c] stroke-[3]" />
                      )}
                    </div>
                    <span className="text-sm font-medium truncate">
                      {playlist.playlistName}
                    </span>
                  </div>
                  <span className="text-xs text-[#8a8a8a] shrink-0 ml-2">
                    {isWorking
                      ? "Đang cập nhật..."
                      : isAdded
                        ? "Đã lưu"
                        : `${count} video`}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-4 pt-4 border-t border-[#525252]">
          {showCreateForm ? (
            <form onSubmit={handleCreateAndAdd} className="space-y-3">
              <input
                type="text"
                autoFocus
                placeholder="Nhập tên danh sách mới..."
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-xs text-[#ececec] outline-hidden focus:border-[#9bf73c]"
              />
              <select
                value={newVisibility}
                onChange={(e) =>
                  setNewVisibility(e.target.value as PlaylistVisibility)
                }
                aria-label="Quyền riêng tư"
                className="w-full px-3 py-2 bg-[#1c1c1c] border border-[#525252] rounded-xl text-xs text-[#ececec] outline-hidden focus:border-[#9bf73c]"
              >
                <option value="PUBLIC">Công khai</option>
                <option value="UNLISTED">Không công khai</option>
                <option value="PRIVATE">Riêng tư</option>
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-3 py-1.5 text-xs text-[#8a8a8a] hover:text-[#ececec] rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim() || creating}
                  className="px-3 py-1.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-lg hover:bg-[#7ad81f] disabled:opacity-50 transition-all cursor-pointer"
                >
                  {creating ? "Đang tạo..." : "Tạo và Lưu"}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-[#9bf73c] hover:bg-[#9bf73c]/10 rounded-xl transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo danh sách phát mới</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

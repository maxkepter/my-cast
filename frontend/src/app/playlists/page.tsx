"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  History,
  ListVideo,
  LogIn,
  Plus,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { PlaylistRes } from "@/types/playlist";
import { PlaylistCard } from "@/components/playlist/playlist-card";
import { CreatePlaylistDialog } from "@/components/playlist/create-playlist-dialog";
import { EditPlaylistDialog } from "@/components/playlist/edit-playlist-dialog";
import { DeletePlaylistDialog } from "@/components/playlist/delete-playlist-dialog";

export default function PlaylistsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [playlists, setPlaylists] = useState<PlaylistRes[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<PlaylistRes | null>(
    null,
  );
  const [deletingPlaylist, setDeletingPlaylist] = useState<PlaylistRes | null>(
    null,
  );

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    let isMounted = true;
    const loadPlaylists = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await videoService.getMyPlaylists(1, 20);
        if (!isMounted) return;
        setPlaylists(res.data);
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(
          extractVideoErrorMessage(err, "Không thể tải danh sách phát."),
        );
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadPlaylists();
    return () => {
      isMounted = false;
    };
  }, [authLoading, isAuthenticated]);

  const handleCreated = (newPlaylist: PlaylistRes) => {
    setPlaylists((prev) => [newPlaylist, ...prev]);
  };

  const handleUpdated = (updated: PlaylistRes) => {
    setPlaylists((prev) =>
      prev.map((p) => (p.playlistId === updated.playlistId ? updated : p)),
    );
  };

  const handleDeleted = (playlistId: string) => {
    setPlaylists((prev) => prev.filter((p) => p.playlistId !== playlistId));
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#141414] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 overflow-y-auto py-8 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto space-y-8">
            {/* Top Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-[#3d3d3d]">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9bf73c] mb-1">
                  <ListVideo className="w-4 h-4" />
                  Bộ sưu tập cá nhân
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ececec]">
                  Danh sách phát của bạn
                </h1>
                <p className="text-xs text-[#8a8a8a] mt-1">
                  Quản lý các bộ sưu tập video, bài giảng và series theo chủ đề
                </p>
              </div>

              {isAuthenticated && (
                <div className="flex items-center gap-3">
                  <Link
                    href="/history"
                    className="px-4 py-2 text-xs font-semibold text-[#d4d4d4] bg-[#2d2d2d] border border-[#525252] rounded-xl hover:bg-[#3d3d3d] hover:text-[#ececec] transition-all flex items-center gap-2"
                  >
                    <History className="w-4 h-4 text-[#9bf73c]" />
                    Lịch sử xem
                  </Link>
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="px-5 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] transition-all flex items-center gap-2 shadow-lg shadow-[#9bf73c]/10 cursor-pointer active:scale-95"
                  >
                    <Plus className="w-4 h-4" />
                    Tạo danh sách phát
                  </button>
                </div>
              )}
            </div>

            {/* Unauthenticated State */}
            {!authLoading && !isAuthenticated ? (
              <div className="py-16 px-6 text-center bg-[#2d2d2d] border border-[#525252] rounded-2xl space-y-4 max-w-lg mx-auto">
                <div className="w-16 h-16 rounded-full bg-[#1c1c1c] text-[#9bf73c] flex items-center justify-center mx-auto border border-[#525252]">
                  <LogIn className="w-7 h-7" />
                </div>
                <h2 className="text-lg font-bold text-[#ececec]">
                  Đăng nhập để xem danh sách phát của bạn
                </h2>
                <p className="text-xs text-[#8a8a8a] leading-relaxed">
                  Tạo, sắp xếp và quản lý các danh sách phát cá nhân hoặc riêng
                  tư trên tài khoản MyCast của bạn.
                </p>
                <Link
                  href="/login?redirect=/playlists"
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-full hover:bg-[#7ad81f] transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  Đăng nhập ngay
                </Link>
              </div>
            ) : loading || authLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl p-4 space-y-3 animate-pulse"
                  >
                    <div className="aspect-video bg-[#141414] rounded-xl" />
                    <div className="h-4 bg-[#3d3d3d] rounded-md w-3/4" />
                    <div className="h-3 bg-[#3d3d3d] rounded-md w-1/2" />
                  </div>
                ))}
              </div>
            ) : errorMessage ? (
              <div className="py-14 px-6 text-center bg-[#2d2d2d] border border-[#525252] rounded-2xl space-y-3 max-w-lg mx-auto">
                <AlertCircle className="w-10 h-10 text-[#ff5c5c] mx-auto" />
                <h3 className="text-base font-bold text-[#ececec]">
                  Không thể tải danh sách phát
                </h3>
                <p className="text-xs text-[#8a8a8a]">{errorMessage}</p>
              </div>
            ) : playlists.length === 0 ? (
              <div className="py-20 text-center bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl p-8 space-y-4 max-w-lg mx-auto">
                <div className="w-16 h-16 rounded-full bg-[#1c1c1c] text-[#9bf73c] flex items-center justify-center mx-auto border border-[#3d3d3d]">
                  <ListVideo className="w-8 h-8" />
                </div>
                <h3 className="text-base font-bold text-[#ececec]">
                  Chưa có danh sách phát nào
                </h3>
                <p className="text-xs text-[#8a8a8a] leading-relaxed">
                  Tạo danh sách phát để lưu trữ và sắp xếp các video yêu thích
                  theo sở thích của bạn.
                </p>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="px-5 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] transition-all inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Tạo danh sách phát đầu tiên
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                {playlists.map((playlist) => (
                  <PlaylistCard
                    key={playlist.playlistId}
                    playlist={playlist}
                    isOwner
                    onEdit={(p) => setEditingPlaylist(p)}
                    onDelete={(p) => setDeletingPlaylist(p)}
                  />
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      <CreatePlaylistDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={handleCreated}
      />

      <EditPlaylistDialog
        isOpen={Boolean(editingPlaylist)}
        playlist={editingPlaylist}
        onClose={() => setEditingPlaylist(null)}
        onUpdated={handleUpdated}
      />

      <DeletePlaylistDialog
        isOpen={Boolean(deletingPlaylist)}
        playlist={deletingPlaylist}
        onClose={() => setDeletingPlaylist(null)}
        onDeleted={handleDeleted}
      />
    </div>
  );
}

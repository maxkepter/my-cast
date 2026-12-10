"use client";

import React, { useCallback, useState } from "react";
import Link from "next/link";
import { History, ListVideo, Loader2, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { AppShell } from "@/components/layout/app-shell";
import {
  AuthRequiredCard,
  EmptyState,
  ErrorState,
} from "@/components/ui/state-cards";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { PlaylistRes } from "@/types/playlist";
import { PlaylistCard } from "@/components/playlist/playlist-card";
import { CreatePlaylistDialog } from "@/components/playlist/create-playlist-dialog";
import { EditPlaylistDialog } from "@/components/playlist/edit-playlist-dialog";
import { DeletePlaylistDialog } from "@/components/playlist/delete-playlist-dialog";

const PAGE_SIZE = 12;

export default function PlaylistsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<PlaylistRes | null>(
    null,
  );
  const [deletingPlaylist, setDeletingPlaylist] = useState<PlaylistRes | null>(
    null,
  );

  const getKey = useCallback((p: PlaylistRes) => p.playlistId, []);
  const fetchPage = useCallback(
    (page: number, size: number) => videoService.getMyPlaylists(page, size),
    [],
  );
  const formatError = useCallback(
    (err: unknown, fallback: string) => extractVideoErrorMessage(err, fallback),
    [],
  );

  const {
    items: playlists,
    setItems: setPlaylists,
    loading,
    loadingMore,
    errorMessage,
    loadMoreError,
    sentinelRef,
    reload,
    loadNextPage,
  } = useInfiniteList<PlaylistRes>({
    enabled: !authLoading && isAuthenticated,
    pageSize: PAGE_SIZE,
    getKey,
    fetchPage,
    errorFallback: "Không thể tải danh sách phát.",
    loadMoreErrorFallback: "Không thể tải thêm danh sách phát.",
    formatError,
  });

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
    <AppShell
      canvasVariant="deep"
      mainClassName="flex-1 overflow-y-auto py-8 px-4 sm:px-6 lg:px-8"
    >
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
          <AuthRequiredCard
            title="Đăng nhập để xem danh sách phát của bạn"
            description="Tạo, sắp xếp và quản lý các danh sách phát cá nhân hoặc riêng tư trên tài khoản MyCast của bạn."
            loginHref="/login?redirect=/playlists"
          />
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
          <ErrorState
            title="Không thể tải danh sách phát"
            message={errorMessage}
            onRetry={reload}
          />
        ) : playlists.length === 0 ? (
          <EmptyState
            icon={<ListVideo className="w-8 h-8 text-[#9bf73c]" aria-hidden="true" />}
            title="Chưa có danh sách phát nào"
            description="Tạo danh sách phát để lưu trữ và sắp xếp các video yêu thích theo sở thích của bạn."
            action={
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="px-5 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] transition-all inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Tạo danh sách phát đầu tiên
              </button>
            }
          />
        ) : (
          <div className="space-y-6">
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

            {/* Infinite Scroll Sentinel */}
            <div ref={sentinelRef} className="h-4" />

            {loadingMore && (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-[#8a8a8a]">
                <Loader2 className="w-4 h-4 animate-spin text-[#9bf73c]" />
                Đang tải thêm danh sách phát...
              </div>
            )}

            {loadMoreError && (
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <p className="text-xs text-[#ff5c5c]">{loadMoreError}</p>
                <button
                  type="button"
                  onClick={() => void loadNextPage()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Tải lại trang tiếp theo
                </button>
              </div>
            )}
          </div>
        )}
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
    </AppShell>
  );
}

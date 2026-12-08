"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  History,
  ListVideo,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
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

const PAGE_SIZE = 12;

export default function PlaylistsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [playlists, setPlaylists] = useState<PlaylistRes[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const sentinelRef = useRef<HTMLDivElement | null>(null);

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
    const loadInitial = async () => {
      setLoading(true);
      setErrorMessage(null);
      setLoadMoreError(null);
      try {
        const res = await videoService.getMyPlaylists(1, PAGE_SIZE);
        if (!isMounted) return;
        const items = Array.isArray(res.data) ? res.data : [];
        setPlaylists(items);
        setPage(1);
        setHasMore(
          items.length === PAGE_SIZE && items.length < (res.total ?? 0),
        );
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(
          extractVideoErrorMessage(err, "Không thể tải danh sách phát."),
        );
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadInitial();
    return () => {
      isMounted = false;
    };
  }, [authLoading, isAuthenticated, refreshTick]);

  const loadNextPage = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const res = await videoService.getMyPlaylists(nextPage, PAGE_SIZE);
      const nextItems = Array.isArray(res.data) ? res.data : [];
      let totalLoaded = 0;
      setPlaylists((prev) => {
        const seen = new Set(prev.map((p) => p.playlistId));
        const unique = nextItems.filter((p) => !seen.has(p.playlistId));
        const merged = [...prev, ...unique];
        totalLoaded = merged.length;
        return merged;
      });
      setPage(nextPage);
      setHasMore(
        nextItems.length === PAGE_SIZE && totalLoaded < (res.total ?? 0),
      );
    } catch (err: unknown) {
      setLoadMoreError(
        extractVideoErrorMessage(err, "Không thể tải thêm danh sách phát."),
      );
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loading, loadingMore, page]);

  useEffect(() => {
    if (!isAuthenticated || authLoading || loading || !hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadNextPage();
        }
      },
      { rootMargin: "240px 0px" },
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [authLoading, hasMore, isAuthenticated, loadNextPage, loading]);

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
              <div className="py-14 px-6 text-center bg-[#2d2d2d] border border-[#525252] rounded-2xl space-y-4 max-w-lg mx-auto">
                <AlertCircle className="w-10 h-10 text-[#ff5c5c] mx-auto" />
                <h3 className="text-base font-bold text-[#ececec]">
                  Không thể tải danh sách phát
                </h3>
                <p className="text-xs text-[#8a8a8a]">{errorMessage}</p>
                <button
                  type="button"
                  onClick={() => setRefreshTick((t) => t + 1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  Thử lại
                </button>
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

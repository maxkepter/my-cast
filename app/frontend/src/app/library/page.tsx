"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Clock,
  Film,
  ListVideo,
  Loader2,
  Plus,
  RotateCcw,
  User,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { ChannelAvatar } from "@/components/ui/channel-avatar";
import { MediaImage } from "@/components/ui/media-image";
import { AuthRequiredCard } from "@/components/ui/state-cards";
import { formatRelativeTimeVi, formatViewCount } from "@/lib/format";
import { useAuth } from "@/contexts/auth-context";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { PlaylistRes } from "@/types/playlist";
import { WatchVideoItem } from "@/types/history";
import { PlaylistCard } from "@/components/playlist/playlist-card";
import { CreatePlaylistDialog } from "@/components/playlist/create-playlist-dialog";

export default function UserLibraryPage() {
  const { user, isAuthenticated, isLoading } = useAuth();

  const [playlists, setPlaylists] = useState<PlaylistRes[]>([]);
  const [playlistsTotal, setPlaylistsTotal] = useState(0);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);

  const [historyItems, setHistoryItems] = useState<WatchVideoItem[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyReloadNonce, setHistoryReloadNonce] = useState(0);

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;

    let isMounted = true;
    const loadPlaylists = async () => {
      setPlaylistsLoading(true);
      try {
        const res = await videoService.getMyPlaylists(1, 6);
        if (!isMounted) return;
        setPlaylists(res.data);
        setPlaylistsTotal(res.total);
      } catch {
        if (!isMounted) return;
        setPlaylists([]);
      } finally {
        if (isMounted) setPlaylistsLoading(false);
      }
    };

    void loadPlaylists();
    return () => {
      isMounted = false;
    };
  }, [isLoading, isAuthenticated]);

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;

    let isMounted = true;
    const loadHistory = async () => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const res = await videoService.getWatchHistory(1, 4);
        if (!isMounted) return;
        setHistoryItems(Array.isArray(res.data) ? res.data : []);
        setHistoryTotal(typeof res.total === "number" ? res.total : 0);
      } catch (err: unknown) {
        if (!isMounted) return;
        setHistoryItems([]);
        setHistoryTotal(0);
        setHistoryError(
          extractVideoErrorMessage(err, "Không thể tải lịch sử xem."),
        );
      } finally {
        if (isMounted) setHistoryLoading(false);
      }
    };

    void loadHistory();
    return () => {
      isMounted = false;
    };
  }, [isLoading, isAuthenticated, historyReloadNonce]);

  const displayedPlaylists = isAuthenticated ? playlists : [];
  const displayedPlaylistsTotal = isAuthenticated ? playlistsTotal : 0;
  const displayedHistory = isAuthenticated ? historyItems : [];
  const displayedHistoryTotal = isAuthenticated ? historyTotal : 0;

  const displayName =
    user?.profile?.displayName || user?.username || "Người dùng";

  return (
    <AppShell
      canvasVariant="deep"
      mainClassName="flex-1 overflow-y-auto p-4 sm:p-6"
    >
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Trường hợp chưa đăng nhập */}
        {!isLoading && !isAuthenticated ? (
          <AuthRequiredCard
            icon={<User className="w-6 h-6" aria-hidden="true" />}
            title="Thưởng thức video yêu thích của bạn"
            description="Đăng nhập để xem lại video đã thích, danh sách phát và các thảo luận của bạn trên MyCast."
            loginHref="/login?redirect=/library"
            className="my-12"
          />
        ) : (
          /* Profile Header Người Dùng Đã Đăng Nhập */
          <div className="p-6 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xl">
            <div className="flex items-center gap-5">
              <ChannelAvatar
                src={user?.profile?.avatar}
                name={displayName}
                size="xl"
                className="w-20 h-20 border-2 border-[#9bf73c]"
                fallbackClassName="text-2xl bg-[#2d2d2d]"
              />
              <div className="space-y-1">
                <h2 className="text-xl font-bold text-[#ececec]">
                  {displayName}
                </h2>
                <div className="flex items-center gap-2 text-xs font-mono text-[#8a8a8a]">
                  <span>@{user?.username || "user"}</span>
                  <span>•</span>
                  <span className="text-[#9bf73c]">
                    Tài khoản Google liên kết
                  </span>
                  {user?.role === "ADMIN" && (
                    <>
                      <span>•</span>
                      <span className="text-[#ff5c5c] font-semibold">
                        Admin
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs text-[#d4d4d4] pt-2">
                  <span>
                    <strong>{displayedPlaylistsTotal}</strong> Danh sách phát
                  </span>
                  <span>•</span>
                  <span>
                    <strong>{displayedHistoryTotal}</strong> Video đã xem
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href={`/channel/${user?.username || "me"}`}
                className="px-4 py-2 rounded-xl bg-[#2d2d2d] hover:bg-[#3d3d3d] text-xs font-semibold text-[#ececec] border border-[#525252] transition-colors flex items-center gap-2"
              >
                <User className="w-4 h-4 text-[#9bf73c]" aria-hidden="true" />
                <span>Xem trang kênh của bạn</span>
              </Link>
            </div>
          </div>
        )}

            {/* Section 1: Lịch sử xem gần đây (Watch History) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#ececec] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#9bf73c]" />
                  <span>Lịch Sử Xem Gần Đây</span>
                </h3>
                {isAuthenticated && (
                  <Link
                    href="/history"
                    className="text-xs text-[#9bf73c] hover:underline"
                  >
                    Xem tất cả lịch sử →
                  </Link>
                )}
              </div>

              {!isAuthenticated ? (
                <div className="p-6 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] text-center text-xs text-[#8a8a8a]">
                  Đăng nhập để xem lại lịch sử video bạn đã xem gần đây.
                </div>
              ) : historyLoading ? (
                <div className="p-8 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] flex items-center justify-center gap-2 text-xs text-[#8a8a8a]">
                  <Loader2 className="w-5 h-5 text-[#9bf73c] animate-spin" />
                  <span>Đang tải lịch sử xem...</span>
                </div>
              ) : historyError ? (
                <div className="p-6 rounded-2xl bg-[#1c1c1c] border border-[#ff5c5c]/40 text-center space-y-3">
                  <AlertCircle className="w-6 h-6 text-[#ff5c5c] mx-auto" />
                  <p className="text-xs text-[#8a8a8a]">{historyError}</p>
                  <button
                    type="button"
                    onClick={() => setHistoryReloadNonce((n) => n + 1)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Thử lại</span>
                  </button>
                </div>
              ) : displayedHistory.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] text-center space-y-2">
                  <Clock className="w-8 h-8 text-[#8a8a8a] mx-auto" />
                  <p className="text-xs text-[#8a8a8a]">
                    Bạn chưa xem video nào gần đây.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {displayedHistory.map((item) => {
                    const thumbUrl = videoService.resolveMediaUrl(
                      item.thumbnail,
                    );
                    const progressPercent =
                      item.durationSeconds &&
                      item.durationSeconds > 0 &&
                      typeof item.watchedSeconds === "number"
                        ? Math.min(
                            100,
                            Math.max(
                              0,
                              Math.round(
                                (item.watchedSeconds / item.durationSeconds) *
                                  100,
                              ),
                            ),
                          )
                        : 0;
                    const watchedAgo = formatRelativeTimeVi(item.watchedAt);

                    return (
                      <Link
                        key={item.videoId}
                        href={`/watch/${encodeURIComponent(item.videoId)}`}
                        className="rounded-xl bg-[#1c1c1c] border border-[#2d2d2d] overflow-hidden hover:border-[#9bf73c]/50 transition-all group"
                      >
                        <div className="relative aspect-video bg-[#141414]">
                          <MediaImage
                            src={thumbUrl}
                            alt={item.title}
                            fallback={
                              <div className="w-full h-full flex items-center justify-center text-[#8a8a8a]">
                                <Film className="w-7 h-7" aria-hidden="true" />
                              </div>
                            }
                          />
                          {progressPercent > 0 && (
                            <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#3d3d3d]">
                              <div
                                className="h-full bg-[#9bf73c]"
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>
                          )}
                        </div>
                        <div className="p-3 space-y-1">
                          <h4 className="text-xs font-bold text-[#ececec] group-hover:text-[#9bf73c] truncate">
                            {item.title}
                          </h4>
                          <span className="text-[10px] text-[#8a8a8a] block truncate">
                            {formatViewCount(item.views)}
                            {watchedAgo ? ` • ${watchedAgo}` : ""}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 3: Danh sách phát của bạn (Personal Playlists) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-[#ececec] flex items-center gap-2">
                  <ListVideo className="w-4 h-4 text-[#9bf73c]" />
                  <span>
                    Danh Sách Phát Của Bạn ({displayedPlaylistsTotal})
                  </span>
                </h3>
                <div className="flex items-center gap-3">
                  {isAuthenticated && displayedPlaylistsTotal > 0 && (
                    <Link
                      href="/playlists"
                      className="text-xs text-[#9bf73c] hover:underline"
                    >
                      Xem tất cả
                    </Link>
                  )}
                  {isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => setIsCreatePlaylistOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#9bf73c] hover:bg-[#7ad81f] text-xs font-bold text-[#1c1c1c] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tạo danh sách mới
                    </button>
                  )}
                </div>
              </div>

              {!isAuthenticated ? (
                <div className="p-6 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] text-center text-xs text-[#8a8a8a]">
                  Đăng nhập để xem và quản lý danh sách phát cá nhân của bạn.
                </div>
              ) : playlistsLoading ? (
                <div className="p-8 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] flex items-center justify-center gap-2 text-xs text-[#8a8a8a]">
                  <Loader2 className="w-5 h-5 text-[#9bf73c] animate-spin" />
                  <span>Đang tải danh sách phát...</span>
                </div>
              ) : displayedPlaylists.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#1c1c1c] border border-[#2d2d2d] text-center space-y-2">
                  <ListVideo className="w-8 h-8 text-[#8a8a8a] mx-auto" />
                  <p className="text-xs text-[#8a8a8a]">
                    Bạn chưa có danh sách phát nào.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {displayedPlaylists.map((playlist) => (
                    <PlaylistCard
                      key={playlist.playlistId}
                      playlist={playlist}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
      <CreatePlaylistDialog
        isOpen={isCreatePlaylistOpen}
        onClose={() => setIsCreatePlaylistOpen(false)}
        onCreated={(created) => {
          setPlaylists((prev) => [created, ...prev].slice(0, 6));
          setPlaylistsTotal((prev) => prev + 1);
        }}
      />
    </AppShell>
  );
}

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  History,
  ListVideo,
  Loader2,
  LogIn,
  RefreshCw,
  ThumbsUp,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import { YtVideoCard } from "@/components/youtube/yt-video-card";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { RecommendedVideoItemRes } from "@/types/recommendation";
import { LikedVideoItemRes } from "@/types/video";

const PAGE_SIZE = 12;

function toRecommendedVideoCard(
  item: LikedVideoItemRes,
): RecommendedVideoItemRes {
  return {
    videoId: item.videoId,
    authorId: item.authorId,
    title: item.title,
    description: item.description ?? "",
    thumbnail: item.thumbnail ?? "",
    views: item.views ?? 0,
    views7d: 0,
    likesCount: item.likesCount ?? 0,
    sharesCount: item.sharesCount ?? 0,
    durationSeconds: item.duration ?? null,
    createdAt: item.createdAt ?? item.likedAt ?? "",
    source: "WATCH_HISTORY",
    channel: item.channel
      ? {
          channelId: item.channel.channelId,
          ownerId: item.channel.ownerId,
          name: item.channel.name,
          handle: item.channel.handle,
          avatarUrl: item.channel.avatarUrl,
        }
      : null,
  };
}

export default function LikedVideosPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [videos, setVideos] = useState<LikedVideoItemRes[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (authLoading || !isAuthenticated) return;

    let isMounted = true;
    const loadInitial = async () => {
      setLoading(true);
      setErrorMessage(null);
      setLoadMoreError(null);
      try {
        const res = await videoService.getMyLikedVideos(1, PAGE_SIZE);
        if (!isMounted) return;
        const items = Array.isArray(res.data) ? res.data : [];
        setVideos(items);
        setTotal(typeof res.total === "number" ? res.total : items.length);
        setPage(1);
        setHasMore(Boolean(res.hasMore));
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(
          extractVideoErrorMessage(
            err,
            "Không thể tải danh sách video đã thích.",
          ),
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

  const fetchNextPage = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const res = await videoService.getMyLikedVideos(nextPage, PAGE_SIZE);
      const nextItems = Array.isArray(res.data) ? res.data : [];
      setVideos((prev) => {
        const seen = new Set(prev.map((v) => v.videoId));
        const unique = nextItems.filter((v) => !seen.has(v.videoId));
        return [...prev, ...unique];
      });
      setTotal(typeof res.total === "number" ? res.total : 0);
      setPage(nextPage);
      setHasMore(Boolean(res.hasMore));
    } catch (err: unknown) {
      setLoadMoreError(
        extractVideoErrorMessage(err, "Không thể tải thêm video đã thích."),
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
          void fetchNextPage();
        }
      },
      { rootMargin: "240px 0px" },
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [authLoading, fetchNextPage, hasMore, isAuthenticated, loading]);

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
                  <ThumbsUp className="w-4 h-4" />
                  Thư viện cá nhân
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ececec]">
                  Video đã thích
                </h1>
                <p className="text-xs text-[#8a8a8a] mt-1">
                  {isAuthenticated && total > 0
                    ? `${total.toLocaleString("vi-VN")} video bạn đã bày tỏ cảm xúc thích`
                    : "Tổng hợp các video bạn đã nhấn thích trên MyCast"}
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
                  <Link
                    href="/playlists"
                    className="px-4 py-2 text-xs font-semibold text-[#d4d4d4] bg-[#2d2d2d] border border-[#525252] rounded-xl hover:bg-[#3d3d3d] hover:text-[#ececec] transition-all flex items-center gap-2"
                  >
                    <ListVideo className="w-4 h-4 text-[#9bf73c]" />
                    Danh sách phát
                  </Link>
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
                  Đăng nhập để xem video đã thích
                </h2>
                <p className="text-xs text-[#8a8a8a] leading-relaxed">
                  Lưu lại những video yêu thích của bạn và xem lại bất cứ lúc
                  nào trên tài khoản MyCast.
                </p>
                <Link
                  href="/login?redirect=/liked"
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-full hover:bg-[#7ad81f] transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  Đăng nhập ngay
                </Link>
              </div>
            ) : loading || authLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl p-3 space-y-3 animate-pulse"
                  >
                    <div className="aspect-video bg-[#141414] rounded-xl" />
                    <div className="flex gap-3">
                      <div className="w-9 h-9 rounded-full bg-[#3d3d3d] shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-4 bg-[#3d3d3d] rounded-md w-4/5" />
                        <div className="h-3 bg-[#3d3d3d] rounded-md w-1/2" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : errorMessage ? (
              <div className="py-14 px-6 text-center bg-[#2d2d2d] border border-[#525252] rounded-2xl space-y-4 max-w-lg mx-auto">
                <AlertCircle className="w-10 h-10 text-[#ff5c5c] mx-auto" />
                <h3 className="text-base font-bold text-[#ececec]">
                  Không thể tải video đã thích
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
            ) : videos.length === 0 ? (
              <div className="py-20 text-center bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl p-8 space-y-4 max-w-lg mx-auto">
                <div className="w-16 h-16 rounded-full bg-[#1c1c1c] text-[#9bf73c] flex items-center justify-center mx-auto border border-[#3d3d3d]">
                  <ThumbsUp className="w-8 h-8" />
                </div>
                <h3 className="text-base font-bold text-[#ececec]">
                  Chưa có video đã thích nào
                </h3>
                <p className="text-xs text-[#8a8a8a] leading-relaxed">
                  Những video bạn nhấn nút thích khi xem sẽ tự động xuất hiện tại
                  đây.
                </p>
                <Link
                  href="/"
                  className="px-5 py-2.5 text-xs font-bold bg-[#9bf73c] text-[#1c1c1c] rounded-xl hover:bg-[#7ad81f] transition-all inline-flex items-center gap-2"
                >
                  Khám phá video
                </Link>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                  {videos.map((video) => (
                    <YtVideoCard
                      key={video.videoId}
                      video={toRecommendedVideoCard(video)}
                    />
                  ))}
                </div>

                {/* Infinite Scroll Sentinel */}
                <div ref={sentinelRef} className="h-4" />

                {loadingMore && (
                  <div className="flex items-center justify-center gap-2 py-4 text-xs text-[#8a8a8a]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#9bf73c]" />
                    Đang tải thêm video...
                  </div>
                )}

                {loadMoreError && (
                  <div className="flex flex-col items-center gap-3 py-4 text-center">
                    <p className="text-xs text-[#ff5c5c]">{loadMoreError}</p>
                    <button
                      type="button"
                      onClick={() => void fetchNextPage()}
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
    </div>
  );
}

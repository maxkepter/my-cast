"use client";

import React, { useCallback } from "react";
import Link from "next/link";
import {
  History,
  ListVideo,
  Loader2,
  RefreshCw,
  ThumbsUp,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useInfiniteList } from "@/hooks/use-infinite-list";
import { AppShell } from "@/components/layout/app-shell";
import {
  AuthRequiredCard,
  EmptyState,
  ErrorState,
} from "@/components/ui/state-cards";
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

  const getKey = useCallback((video: LikedVideoItemRes) => video.videoId, []);
  const fetchPage = useCallback(
    (page: number, size: number) => videoService.getMyLikedVideos(page, size),
    [],
  );
  const formatError = useCallback(
    (err: unknown, fallback: string) => extractVideoErrorMessage(err, fallback),
    [],
  );

  const {
    items: videos,
    total,
    loading,
    loadingMore,
    errorMessage,
    loadMoreError,
    sentinelRef,
    reload,
    loadNextPage,
  } = useInfiniteList<LikedVideoItemRes>({
    enabled: !authLoading && isAuthenticated,
    pageSize: PAGE_SIZE,
    getKey,
    fetchPage,
    errorFallback: "Không thể tải danh sách video đã thích.",
    loadMoreErrorFallback: "Không thể tải thêm video đã thích.",
    formatError,
  });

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
          <AuthRequiredCard
            title="Đăng nhập để xem video đã thích"
            description="Lưu lại những video yêu thích của bạn và xem lại bất cứ lúc nào trên tài khoản MyCast."
            loginHref="/login?redirect=/liked"
          />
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
          <ErrorState
            title="Không thể tải video đã thích"
            message={errorMessage}
            onRetry={reload}
          />
        ) : videos.length === 0 ? (
          <EmptyState
            icon={<ThumbsUp className="w-8 h-8 text-[#9bf73c]" aria-hidden="true" />}
            title="Chưa có video đã thích nào"
            description="Những video bạn nhấn nút thích khi xem sẽ tự động xuất hiện tại đây."
            actionLabel="Khám phá video"
            actionHref="/"
          />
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
    </AppShell>
  );
}

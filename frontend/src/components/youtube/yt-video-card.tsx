"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Film, ListPlus, MoreVertical, Share2 } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { AddToPlaylistModal } from "@/components/video/add-to-playlist-modal";
import { videoService } from "@/services/video.service";
import { RecommendedVideoItemRes } from "@/types/recommendation";

export function formatDurationSeconds(seconds?: number | null): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    return "";
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatViewCount(views: number): string {
  const safeViews = Number.isFinite(views) && views >= 0 ? views : 0;
  if (safeViews >= 1_000_000) {
    const val = (safeViews / 1_000_000).toFixed(1).replace(/\.0$/, "");
    return `${val} Tr lượt xem`;
  }
  if (safeViews >= 1_000) {
    const val = (safeViews / 1_000).toFixed(1).replace(/\.0$/, "");
    return `${val}K lượt xem`;
  }
  return `${safeViews.toLocaleString("vi-VN")} lượt xem`;
}

export function formatRelativeTimeVi(isoDate?: string | null): string {
  if (!isoDate) return "";
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return "";

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return "Vừa xong";

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ngày trước`;

  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks} tuần trước`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} tháng trước`;

  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears} năm trước`;
}

export function getChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getRecommendedChannelHref(
  item: Pick<RecommendedVideoItemRes, "authorId" | "channel">,
): string {
  if (item.channel?.handle) {
    return `/channel/${encodeURIComponent(item.channel.handle)}`;
  }
  const ownerId = item.channel?.ownerId || item.authorId;
  return `/channel/${encodeURIComponent(ownerId)}`;
}

interface YtVideoCardProps {
  video: RecommendedVideoItemRes;
}

export function YtVideoCard({ video }: YtVideoCardProps) {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [showMenu, setShowMenu] = useState(false);
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [thumbError, setThumbError] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const videoId = video.videoId;
  const title = video.title;
  const thumbnailUrl = videoService.resolveMediaUrl(video.thumbnail);
  const durationLabel = formatDurationSeconds(video.durationSeconds);
  const channelName = video.channel?.name || "Kênh MyCast";
  const channelAvatarUrl = videoService.resolveMediaUrl(
    video.channel?.avatarUrl,
  );
  const channelHref = getRecommendedChannelHref(video);
  const viewsLabel = formatViewCount(video.views);
  const timestampLabel = formatRelativeTimeVi(video.createdAt);

  const handleShare = () => {
    setShowMenu(false);
    if (typeof window !== "undefined" && navigator?.clipboard) {
      const shareUrl = `${window.location.origin}/watch/${videoId}`;
      void navigator.clipboard.writeText(shareUrl).catch(() => undefined);
    }
  };

  const handleOpenPlaylistModal = () => {
    setShowMenu(false);
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }
    setIsPlaylistModalOpen(true);
  };

  return (
    <div className="flex flex-col group relative">
      {/* KHỐI THUMBNAIL (16:9) */}
      <Link
        href={`/watch/${videoId}`}
        className="relative aspect-video w-full rounded-xl overflow-hidden bg-[#2d2d2d] border border-[#3d3d3d]"
      >
        {thumbnailUrl && !thumbError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl}
            alt={title}
            onError={() => setThumbError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#2d2d2d] text-[#8a8a8a]">
            <Film className="w-8 h-8" />
          </div>
        )}

        {/* Badge thời lượng ở góc dưới phải */}
        {durationLabel && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-[#141414]/85 text-[#ececec] text-xs font-semibold backdrop-blur-sm font-mono">
            {durationLabel}
          </span>
        )}

        {/* Hover overlay preview line */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#9bf73c] scale-x-0 group-hover:scale-x-100 transition-transform origin-left duration-200" />
      </Link>

      {/* THÔNG TIN VIDEO & KÊNH */}
      <div className="flex gap-3 pt-3">
        {/* Avatar kênh */}
        <Link href={channelHref} className="shrink-0">
          {channelAvatarUrl && !avatarError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={channelAvatarUrl}
              alt={channelName}
              onError={() => setAvatarError(true)}
              className="w-9 h-9 rounded-full object-cover border border-[#525252] hover:border-[#9bf73c] transition-colors bg-[#2d2d2d]"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-[#2d2d2d] border border-[#525252] hover:border-[#9bf73c] flex items-center justify-center text-xs font-bold text-[#9bf73c] transition-colors">
              {getChannelInitials(channelName)}
            </div>
          )}
        </Link>

        {/* Tiêu đề & Metadata */}
        <div className="flex-1 min-w-0 pr-2">
          <Link href={`/watch/${videoId}`}>
            <h3 className="text-sm font-semibold text-[#ececec] line-clamp-2 leading-snug group-hover:text-[#9bf73c] transition-colors">
              {title}
            </h3>
          </Link>

          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#8a8a8a]">
            <Link
              href={channelHref}
              className="hover:text-[#d4d4d4] truncate transition-colors"
            >
              {channelName}
            </Link>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-[#8a8a8a] mt-0.5">
            <span>{viewsLabel}</span>
            {timestampLabel && (
              <>
                <span>•</span>
                <span>{timestampLabel}</span>
              </>
            )}
          </div>
        </div>

        {/* Menu 3 chấm */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setShowMenu((prev) => !prev)}
            className="p-1 rounded-full text-[#8a8a8a] hover:text-[#ececec] hover:bg-[#2d2d2d] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
            title="Tùy chọn khác"
            aria-label="Tùy chọn video"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {showMenu && (
            <div className="absolute right-0 top-8 z-30 w-48 rounded-xl bg-[#2d2d2d] border border-[#525252] shadow-2xl py-1.5 text-xs text-[#ececec]">
              <Link
                href={`/watch/${videoId}`}
                onClick={() => setShowMenu(false)}
                className="w-full text-left px-4 py-2 hover:bg-[#3d3d3d] flex items-center gap-2.5"
              >
                <Clock className="w-4 h-4 text-[#8a8a8a]" />
                <span>Xem ngay</span>
              </Link>
              <button
                type="button"
                onClick={handleOpenPlaylistModal}
                className="w-full text-left px-4 py-2 hover:bg-[#3d3d3d] flex items-center gap-2.5 cursor-pointer"
              >
                <ListPlus className="w-4 h-4 text-[#8a8a8a]" />
                <span>Danh sách phát</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="w-full text-left px-4 py-2 hover:bg-[#3d3d3d] flex items-center gap-2.5 text-[#9bf73c] cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Chia sẻ video</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <AddToPlaylistModal
        videoId={videoId}
        isOpen={isPlaylistModalOpen}
        onClose={() => setIsPlaylistModalOpen(false)}
      />
    </div>
  );
}

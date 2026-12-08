"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Film, RefreshCw } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { videoService } from "@/services/video.service";
import {
  extractRecommendationErrorMessage,
  recommendationService,
} from "@/services/recommendation.service";
import { RecommendedVideoItemRes } from "@/types/recommendation";
import {
  formatDurationSeconds,
  formatViewCount,
} from "@/components/youtube/yt-video-card";

interface WatchRecommendationsSidebarProps {
  videoId: string;
}

interface SidebarItemCardProps {
  item: RecommendedVideoItemRes;
}

function SidebarItemCard({ item }: SidebarItemCardProps) {
  const [thumbError, setThumbError] = useState(false);
  const thumbnailUrl = videoService.resolveMediaUrl(item.thumbnail);
  const durationLabel = formatDurationSeconds(item.durationSeconds);
  const channelName = item.channel?.name || "Kênh MyCast";
  const isSameChannel = item.source === "CHANNEL_TRENDING_7D";

  return (
    <Link
      href={`/watch/${item.videoId}`}
      className="flex gap-3 p-2 rounded-xl bg-[#1c1c1c] border border-[#2d2d2d] hover:bg-[#2d2d2d] hover:border-[#525252] transition-colors group"
    >
      <div className="w-36 aspect-video rounded-lg overflow-hidden bg-[#2d2d2d] shrink-0 relative">
        {thumbnailUrl && !thumbError ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnailUrl}
            alt={item.title}
            onError={() => setThumbError(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#2d2d2d] text-[#8a8a8a]">
            <Film className="w-5 h-5" />
          </div>
        )}

        {durationLabel && (
          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#141414]/90 text-[10px] font-mono text-[#ececec]">
            {durationLabel}
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
        <h4 className="text-xs font-semibold text-[#ececec] group-hover:text-[#9bf73c] line-clamp-2 leading-snug transition-colors">
          {item.title}
        </h4>

        <div className="space-y-1 mt-1">
          <p className="text-[11px] text-[#8a8a8a] truncate">{channelName}</p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#8a8a8a] truncate">
              {formatViewCount(item.views)}
            </span>
            <span
              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                isSameChannel
                  ? "bg-[#2e5410] text-[#9bf73c]"
                  : "bg-[#3d3d3d] text-[#d4d4d4]"
              }`}
            >
              {isSameChannel ? "Cùng kênh" : "Đề xuất"}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export function WatchRecommendationsSidebar({
  videoId,
}: WatchRecommendationsSidebarProps) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [items, setItems] = useState<RecommendedVideoItemRes[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!videoId || authLoading) return;
    let isMounted = true;

    const loadRecommendations = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await recommendationService.getWatchRecommendations(videoId);
        if (!isMounted) return;
        const safeItems = Array.isArray(res?.items) ? res.items.slice(0, 40) : [];
        setItems(safeItems);
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(extractRecommendationErrorMessage(err));
        setItems([]);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadRecommendations();
    return () => {
      isMounted = false;
    };
  }, [videoId, isAuthenticated, authLoading, reloadNonce]);

  return (
    <section aria-label="Video đề xuất tiếp theo" className="space-y-3">
      <div className="flex items-center justify-between pb-2 border-b border-[#525252]/50">
        <h3 className="text-xs font-bold text-[#ececec] uppercase tracking-wider">
          Video Tiếp Theo
        </h3>
        <span className="text-[11px] font-medium text-[#9bf73c]">
          {loading ? "Đang tải..." : `${items.length} đề xuất`}
        </span>
      </div>

      {authLoading || loading ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex gap-3 p-2 rounded-xl bg-[#2d2d2d] border border-[#525252]/60 animate-pulse"
            >
              <div className="w-36 aspect-video rounded-lg bg-[#3d3d3d] shrink-0" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-3 bg-[#3d3d3d] rounded w-full" />
                <div className="h-3 bg-[#3d3d3d] rounded w-3/4" />
                <div className="h-2.5 bg-[#3d3d3d] rounded w-1/2 mt-2" />
              </div>
            </div>
          ))}
        </div>
      ) : errorMessage ? (
        <div className="rounded-xl bg-[#2d2d2d] border border-[#525252] p-5 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center">
            <AlertCircle className="w-5 h-5 text-[#ff5c5c]" />
          </div>
          <p className="text-xs text-[#d4d4d4]">{errorMessage}</p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Thử lại</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl bg-[#2d2d2d] border border-[#525252] p-5 text-center space-y-2">
          <Film className="w-6 h-6 mx-auto text-[#8a8a8a]" />
          <p className="text-xs text-[#8a8a8a]">
            Chưa có video đề xuất phù hợp.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <SidebarItemCard key={item.videoId} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}

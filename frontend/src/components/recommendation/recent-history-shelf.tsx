"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ChevronRight, Clock, Film, History } from "lucide-react";
import { videoService } from "@/services/video.service";
import { RecommendedVideoItemRes } from "@/types/recommendation";
import {
  formatDurationSeconds,
  formatRelativeTimeVi,
} from "@/components/youtube/yt-video-card";

interface RecentHistoryShelfProps {
  items: RecommendedVideoItemRes[];
}

interface RecentHistoryCardProps {
  item: RecommendedVideoItemRes;
}

function RecentHistoryCard({ item }: RecentHistoryCardProps) {
  const [thumbError, setThumbError] = useState(false);
  const thumbnailUrl = videoService.resolveMediaUrl(item.thumbnail);
  const durationLabel = formatDurationSeconds(item.durationSeconds);
  const watchedTimeLabel = formatRelativeTimeVi(
    item.watchedAt ?? item.createdAt,
  );
  const channelName = item.channel?.name || "Kênh MyCast";

  return (
    <Link
      href={`/watch/${item.videoId}`}
      className="group w-56 sm:w-60 shrink-0 rounded-xl bg-[#2d2d2d] border border-[#525252] hover:bg-[#3d3d3d] hover:border-[#9bf73c]/60 transition-colors overflow-hidden flex flex-col"
    >
      <div className="relative aspect-video w-full bg-[#141414] overflow-hidden">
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
          <div className="w-full h-full flex items-center justify-center bg-[#141414] text-[#8a8a8a]">
            <Film className="w-6 h-6" />
          </div>
        )}

        {durationLabel && (
          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#141414]/90 text-[#ececec] text-[10px] font-semibold font-mono">
            {durationLabel}
          </span>
        )}
      </div>

      <div className="p-3 flex-1 flex flex-col justify-between gap-2">
        <h3 className="text-xs font-semibold text-[#ececec] group-hover:text-[#9bf73c] line-clamp-2 leading-snug transition-colors">
          {item.title}
        </h3>

        <div className="space-y-0.5">
          <p className="text-[11px] text-[#8a8a8a] truncate">{channelName}</p>
          {watchedTimeLabel && (
            <div className="flex items-center gap-1 text-[11px] text-[#8a8a8a]">
              <Clock className="w-3 h-3 shrink-0" />
              <span className="truncate">{watchedTimeLabel}</span>
            </div>
          )}
        </div>
      </div>
    </Link>
  );
}

export function RecentHistoryShelf({ items }: RecentHistoryShelfProps) {
  const visibleItems = items.slice(0, 10);
  if (visibleItems.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Đã xem gần đây"
      className="mb-8 pb-6 border-b border-[#525252]/50"
    >
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2d2d2d] border border-[#525252] text-[#9bf73c]">
            <History className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#ececec] tracking-tight">
              Đã xem gần đây
            </h2>
          </div>
        </div>

        <Link
          href="/history"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#9bf73c] hover:text-[#7ad81f] transition-colors"
        >
          <span>Xem tất cả</span>
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="flex gap-4 overflow-x-auto pb-2">
        {visibleItems.map((item) => (
          <RecentHistoryCard key={item.videoId} item={item} />
        ))}
      </div>
    </section>
  );
}

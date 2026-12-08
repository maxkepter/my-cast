"use client";

import React from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { MediaImage } from "@/components/ui/media-image";
import {
  formatDurationSeconds,
  formatShortDateTimeVi,
} from "@/lib/format";
import { WatchVideoItem } from "@/types/history";

export interface WatchHistoryItemProps {
  item: WatchVideoItem;
  onRemove: (videoId: string) => void;
}

export function WatchHistoryItem({ item, onRemove }: WatchHistoryItemProps) {
  const watchedSec = item.watchedSeconds || 0;
  const durationSec = item.durationSeconds || 600;
  const progressRatio = Math.min(
    100,
    Math.round((watchedSec / durationSec) * 100),
  );

  return (
    <div className="group relative flex flex-col sm:flex-row items-start sm:items-center gap-4 p-3 bg-[#2d2d2d] border border-[#3d3d3d] hover:border-[#525252] rounded-2xl transition-all">
      {/* Thumbnail with Lime progress bar */}
      <Link
        href={`/watch/${item.videoId}`}
        className="relative w-full sm:w-56 aspect-video rounded-xl overflow-hidden bg-black shrink-0 border border-[#3d3d3d] group-hover:border-[#525252] transition-colors"
      >
        <MediaImage
          src={item.thumbnail}
          alt={item.title}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          fallbackClassName="w-full h-full flex items-center justify-center bg-[#141414] text-[#8a8a8a]"
        />

        {/* Duration badge */}
        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 bg-black/85 text-[10px] font-mono font-medium rounded-sm text-[#ececec]">
          {formatDurationSeconds(durationSec, "0:00")}
        </span>

        {/* Progress bar Lime #9bf73c at bottom of thumbnail */}
        <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
          <div
            className="h-full bg-[#9bf73c] transition-all"
            style={{ width: `${progressRatio}%` }}
          />
        </div>
      </Link>

      {/* Info */}
      <div className="flex-1 min-w-0 space-y-1">
        <Link href={`/watch/${item.videoId}`}>
          <h4 className="text-sm font-bold text-[#ececec] group-hover:text-[#9bf73c] transition-colors line-clamp-2">
            {item.title}
          </h4>
        </Link>
        {item.description && (
          <p className="text-xs text-[#8a8a8a] line-clamp-1">
            {item.description}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#8a8a8a] pt-1">
          <span>{item.views?.toLocaleString()} lượt xem</span>
          <span>•</span>
          <span>
            Đã xem {formatDurationSeconds(watchedSec, "0:00")} ({progressRatio}%)
          </span>
          {item.watchedAt && (
            <>
              <span>•</span>
              <span className="text-[#9bf73c]">
                {formatShortDateTimeVi(item.watchedAt)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Action Remove button */}
      <div className="self-end sm:self-center shrink-0">
        <button
          type="button"
          onClick={() => onRemove(item.videoId)}
          title="Xóa khỏi lịch sử xem"
          className="p-2 text-[#8a8a8a] hover:text-[#ff5c5c] hover:bg-[#3d3d3d] rounded-xl transition-all cursor-pointer"
          aria-label="Xóa video khỏi lịch sử"
        >
          <Trash2 className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

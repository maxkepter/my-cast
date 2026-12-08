"use client";

import React from "react";
import Link from "next/link";
import { Film } from "lucide-react";
import {
  formatDurationSeconds,
  formatRelativeTimeVi,
  formatViewCount,
  getChannelInitials,
} from "@/components/youtube/yt-video-card";
import { SearchVideoItem } from "@/types/search";

export interface SearchVideoCardProps {
  video: SearchVideoItem;
}

export function SearchVideoCard({ video }: SearchVideoCardProps) {
  const watchHref = `/watch/${encodeURIComponent(video.videoId)}`;
  const channelHref = `/channel/${encodeURIComponent(
    video.channel?.handle || video.authorId,
  )}`;
  const durationLabel = formatDurationSeconds(video.durationSeconds);
  const relativeTime = formatRelativeTimeVi(video.createdAt);
  const channelName = video.channel?.name || "MyCast Creator";

  return (
    <article className="group flex flex-col gap-3 rounded-xl p-2 transition-colors hover:bg-[#2d2d2d]/60 sm:flex-row sm:gap-4">
      <Link
        href={watchHref}
        className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-[#2d2d2d] sm:w-80"
      >
        {video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#2d2d2d] text-[#8a8a8a]">
            <Film className="h-10 w-10" />
          </div>
        )}
        {durationLabel && (
          <span className="absolute bottom-2 right-2 rounded bg-[#141414]/90 px-1.5 py-0.5 text-xs font-medium text-[#ececec]">
            {durationLabel}
          </span>
        )}
      </Link>

      <div className="min-w-0 flex-1 space-y-2 py-0.5">
        <Link
          href={watchHref}
          className="line-clamp-2 text-base font-semibold tracking-[-0.01em] text-[#ececec] transition-colors group-hover:text-[#9bf73c]"
        >
          {video.title}
        </Link>

        <p className="text-xs font-medium text-[#8a8a8a]">
          {formatViewCount(video.views)}
          {relativeTime ? ` • ${relativeTime}` : ""}
        </p>

        <Link
          href={channelHref}
          className="inline-flex items-center gap-2 py-0.5 text-xs font-medium text-[#d4d4d4] transition-colors hover:text-[#ececec]"
        >
          {video.channel?.avatarUrl ? (
            <img
              src={video.channel.avatarUrl}
              alt={channelName}
              className="h-6 w-6 rounded-full border border-[#3d3d3d] object-cover"
            />
          ) : (
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#3d3d3d] bg-[#2d2d2d] text-[10px] font-semibold text-[#9bf73c]">
              {getChannelInitials(channelName)}
            </span>
          )}
          <span className="truncate">{channelName}</span>
        </Link>

        {video.description && (
          <p className="line-clamp-2 text-xs leading-relaxed text-[#d4d4d4]">
            {video.description}
          </p>
        )}
      </div>
    </article>
  );
}

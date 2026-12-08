"use client";

import React from "react";
import Link from "next/link";
import { Users } from "lucide-react";
import { SubscribeButton } from "@/components/channel/subscribe-button";
import { getChannelInitials } from "@/components/youtube/yt-video-card";
import { SearchChannelItem } from "@/types/search";

function formatFollowersCount(count: number): string {
  const safe = Number.isFinite(count) && count >= 0 ? count : 0;
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, "")} Tr`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return safe.toLocaleString("vi-VN");
}

export interface SearchChannelCardProps {
  channel: SearchChannelItem;
}

export function SearchChannelCard({ channel }: SearchChannelCardProps) {
  const channelHref = `/channel/${encodeURIComponent(
    channel.handle || channel.ownerId,
  )}`;
  const normalizedHandle = channel.handle.startsWith("@")
    ? channel.handle
    : `@${channel.handle}`;

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-[#3d3d3d] bg-[#2d2d2d]/60 p-4 transition-colors hover:border-[#525252] hover:bg-[#2d2d2d] sm:flex-row sm:items-center">
      <Link
        href={channelHref}
        className="flex shrink-0 items-center justify-start sm:w-80 sm:justify-center"
      >
        {channel.avatarUrl ? (
          <img
            src={channel.avatarUrl}
            alt={channel.name}
            className="h-14 w-14 rounded-full border border-[#3d3d3d] bg-[#2d2d2d] object-cover sm:h-24 sm:w-24"
          />
        ) : (
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#3d3d3d] bg-[#141414] text-base font-bold text-[#9bf73c] sm:h-24 sm:w-24 sm:text-xl">
            {channel.name ? (
              getChannelInitials(channel.name)
            ) : (
              <Users className="h-6 w-6" />
            )}
          </div>
        )}
      </Link>

      <div className="min-w-0 flex-1 space-y-1.5">
        <Link
          href={channelHref}
          className="block truncate text-base font-semibold text-[#ececec] transition-colors hover:text-[#9bf73c] sm:text-lg"
        >
          {channel.name}
        </Link>
        <p className="text-xs font-medium text-[#8a8a8a]">
          {normalizedHandle} • {formatFollowersCount(channel.followersCount)}{" "}
          người đăng ký • {channel.totalVideos.toLocaleString("vi-VN")} video
        </p>
        {channel.bio && (
          <p className="line-clamp-2 text-xs leading-relaxed text-[#d4d4d4]">
            {channel.bio}
          </p>
        )}
      </div>

      <div className="shrink-0 sm:self-center">
        <SubscribeButton
          channelId={channel.channelId}
          ownerId={channel.ownerId}
          initialFollowing={Boolean(channel.isFollowedByViewer)}
          initialFollowersCount={channel.followersCount}
          size="md"
        />
      </div>
    </article>
  );
}

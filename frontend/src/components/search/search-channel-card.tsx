"use client";

import React from "react";
import Link from "next/link";
import { SubscribeButton } from "@/components/channel/subscribe-button";
import { ChannelAvatar } from "@/components/ui/channel-avatar";
import { formatCompactCount } from "@/lib/format";
import { SearchChannelItem } from "@/types/search";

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
        <ChannelAvatar
          src={channel.avatarUrl}
          name={channel.name || "MyCast"}
          size="xl"
          className="border-[#3d3d3d] sm:h-24 sm:w-24"
          fallbackClassName="bg-[#141414] sm:text-xl"
        />
      </Link>

      <div className="min-w-0 flex-1 space-y-1.5">
        <Link
          href={channelHref}
          className="block truncate text-base font-semibold text-[#ececec] transition-colors hover:text-[#9bf73c] sm:text-lg"
        >
          {channel.name}
        </Link>
        <p className="text-xs font-medium text-[#8a8a8a]">
          {normalizedHandle} • {formatCompactCount(channel.followersCount)}{" "}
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

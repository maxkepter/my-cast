"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, ListVideo } from "lucide-react";
import { MediaImage } from "@/components/ui/media-image";
import { formatRelativeTimeVi } from "@/lib/format";
import { SearchPlaylistItem } from "@/types/search";

export interface SearchPlaylistCardProps {
  playlist: SearchPlaylistItem;
}

export function SearchPlaylistCard({ playlist }: SearchPlaylistCardProps) {
  const playlistHref = `/playlists/${encodeURIComponent(playlist.playlistId)}`;
  const channelHref = `/channel/${encodeURIComponent(
    playlist.channel?.handle || playlist.authorId,
  )}`;
  const channelName = playlist.channel?.name || "MyCast Creator";
  const updatedLabel = formatRelativeTimeVi(playlist.updatedAt);

  return (
    <article className="group flex flex-col gap-3 rounded-xl p-2 transition-colors hover:bg-[#2d2d2d]/60 sm:flex-row sm:gap-4">
      <Link
        href={playlistHref}
        className="w-full shrink-0 sm:w-80"
        aria-label={`Mở danh sách phát ${playlist.title}`}
      >
        <div className="mx-4 h-1.5 rounded-t-lg bg-[#525252]/60" />
        <div className="mx-2 h-1.5 rounded-t-lg bg-[#3d3d3d]" />
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#2d2d2d]">
          <MediaImage
            src={playlist.thumbnailUrl}
            alt={playlist.title}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
            fallback={
              <div className="flex h-full w-full items-center justify-center bg-[#2d2d2d] text-[#8a8a8a]">
                <ListVideo className="h-10 w-10" aria-hidden="true" />
              </div>
            }
          />
          <div className="absolute inset-y-0 right-0 flex w-28 flex-col items-center justify-center gap-1.5 bg-[#141414]/85 px-2 text-[#ececec]">
            <ListVideo className="h-5 w-5 text-[#9bf73c]" />
            <span className="text-xs font-semibold">
              {playlist.videoCount} video
            </span>
          </div>
        </div>
      </Link>

      <div className="min-w-0 flex-1 space-y-2 py-0.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#3d3d3d] bg-[#2d2d2d] px-2.5 py-0.5 text-[11px] font-medium text-[#ececec]">
            <ListVideo className="h-3 w-3 text-[#9bf73c]" />
            Danh sách phát
          </span>
        </div>

        <Link
          href={playlistHref}
          className="line-clamp-2 block text-base font-semibold tracking-[-0.01em] text-[#ececec] transition-colors group-hover:text-[#9bf73c]"
        >
          {playlist.title}
        </Link>

        <p className="text-xs font-medium text-[#8a8a8a]">
          <Link
            href={channelHref}
            className="text-[#d4d4d4] transition-colors hover:text-[#ececec]"
          >
            {channelName}
          </Link>
          {updatedLabel ? ` • Cập nhật ${updatedLabel}` : ""}
        </p>

        {playlist.description && (
          <p className="line-clamp-2 text-xs leading-relaxed text-[#d4d4d4]">
            {playlist.description}
          </p>
        )}

        <Link
          href={playlistHref}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#9bf73c] hover:underline"
        >
          <span>Xem toàn bộ danh sách phát</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </article>
  );
}

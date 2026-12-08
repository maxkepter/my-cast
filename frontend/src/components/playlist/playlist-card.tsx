"use client";

import React from "react";
import Link from "next/link";
import {
  ChevronRight,
  ListVideo,
  Pencil,
  Play,
  Trash2,
} from "lucide-react";
import { MediaImage } from "@/components/ui/media-image";
import { videoService } from "@/services/video.service";
import { PlaylistRes } from "@/types/playlist";

export interface PlaylistCardProps {
  playlist: PlaylistRes;
  isOwner?: boolean;
  onEdit?: (playlist: PlaylistRes) => void;
  onDelete?: (playlist: PlaylistRes) => void;
}

const FALLBACK_THUMBNAIL =
  "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800";

export function PlaylistCard({
  playlist,
  isOwner = false,
  onEdit,
  onDelete,
}: PlaylistCardProps) {
  const firstVideo = playlist.videos[0];
  const videoCount = playlist.videoCount ?? playlist.videos.length;
  const thumbnail =
    videoService.resolveMediaUrl(firstVideo?.thumbnail) || FALLBACK_THUMBNAIL;

  const getVisibilityBadge = (visibility = "PUBLIC") => {
    switch (visibility) {
      case "PRIVATE":
        return {
          label: "Riêng tư",
          className: "bg-[#ff5c5c]/10 text-[#ff5c5c] border-[#ff5c5c]/30",
        };
      case "UNLISTED":
        return {
          label: "Không công khai",
          className: "bg-[#f7c93c]/10 text-[#f7c93c] border-[#f7c93c]/30",
        };
      case "PUBLIC":
      default:
        return {
          label: "Công khai",
          className: "bg-[#9bf73c]/10 text-[#9bf73c] border-[#9bf73c]/30",
        };
    }
  };

  const badge = getVisibilityBadge(playlist.visibility);

  return (
    <div className="group relative bg-[#2d2d2d] border border-[#3d3d3d] hover:border-[#525252] rounded-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-black/40">
      <Link href={`/playlists/${playlist.playlistId}`} className="block">
        {/* Thumbnail Stack Container */}
        <div className="relative aspect-video w-full overflow-hidden bg-[#141414]">
          <div className="absolute top-0 inset-x-2 h-2 bg-[#3d3d3d]/50 rounded-t-xl -translate-y-1 opacity-70 group-hover:-translate-y-2 transition-transform duration-300" />

          <MediaImage
            src={thumbnail}
            alt={playlist.playlistName}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            fallbackClassName="w-full h-full flex items-center justify-center bg-[#141414] text-[#8a8a8a]"
          />

          {/* Video count overlay sidebar on right edge */}
          <div className="absolute inset-y-0 right-0 w-24 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center text-[#ececec] px-2 text-center border-l border-white/10">
            <ListVideo className="w-6 h-6 mb-1 text-[#9bf73c]" />
            <span className="text-xs font-bold leading-tight">
              {videoCount}
            </span>
            <span className="text-[10px] text-[#8a8a8a]">video</span>
          </div>

          {/* Play button hover overlay */}
          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
            <div className="w-12 h-12 rounded-full bg-[#9bf73c] text-[#1c1c1c] flex items-center justify-center transform scale-75 group-hover:scale-100 transition-transform shadow-lg">
              <Play className="w-6 h-6 fill-current translate-x-0.5" />
            </div>
          </div>
        </div>

        {/* Info Container */}
        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[#ececec] truncate group-hover:text-[#9bf73c] transition-colors">
              {playlist.playlistName}
            </h4>
            <span
              className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold shrink-0 ${badge.className}`}
            >
              {badge.label}
            </span>
          </div>

          {playlist.playlistDescription && (
            <p className="text-xs text-[#8a8a8a] line-clamp-2 leading-relaxed">
              {playlist.playlistDescription}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between text-[11px] text-[#8a8a8a] border-t border-[#3d3d3d]">
            <span>Xem toàn bộ danh sách</span>
            <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform text-[#9bf73c]" />
          </div>
        </div>
      </Link>

      {/* Optional owner quick actions */}
      {isOwner && (onEdit || onDelete) && (
        <div className="px-4 pb-3 flex items-center justify-end gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onEdit(playlist);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1c1c1c] hover:bg-[#3d3d3d] border border-[#525252] text-[11px] font-semibold text-[#ececec] transition-colors cursor-pointer"
              aria-label="Sửa danh sách phát"
            >
              <Pencil className="w-3 h-3 text-[#9bf73c]" />
              <span>Sửa</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onDelete(playlist);
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1c1c1c] hover:bg-[#ff5c5c]/15 border border-[#525252] hover:border-[#ff5c5c]/40 text-[11px] font-semibold text-[#ff5c5c] transition-colors cursor-pointer"
              aria-label="Xóa danh sách phát"
            >
              <Trash2 className="w-3 h-3" />
              <span>Xóa</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

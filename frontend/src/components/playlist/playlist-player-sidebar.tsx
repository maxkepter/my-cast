"use client";

import React from "react";
import {
  ArrowDown,
  ArrowUp,
  Repeat,
  SkipBack,
  SkipForward,
  Trash2,
} from "lucide-react";
import { videoService } from "@/services/video.service";
import { PlaylistRes, PlaylistVideoItem } from "@/types/playlist";

export interface PlaylistPlayerSidebarProps {
  playlist: PlaylistRes;
  currentIndex: number;
  onSelectVideo: (index: number) => void;
  loop?: boolean;
  onToggleLoop?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  isOwner?: boolean;
  onMoveVideo?: (index: number, direction: "up" | "down") => void;
  onRemoveVideo?: (videoId: string) => void;
  className?: string;
}

const FALLBACK_THUMBNAIL =
  "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400";

function formatDuration(seconds?: number | null): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    return "--:--";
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

export function PlaylistPlayerSidebar({
  playlist,
  currentIndex,
  onSelectVideo,
  loop = false,
  onToggleLoop,
  onPrev,
  onNext,
  isOwner = false,
  onMoveVideo,
  onRemoveVideo,
  className = "",
}: PlaylistPlayerSidebarProps) {
  const total = playlist.videos.length;
  const canPrev = total > 0 && (currentIndex > 0 || loop);
  const canNext = total > 0 && (currentIndex < total - 1 || loop);

  return (
    <div
      className={`w-full bg-[#141414] border border-[#3d3d3d] rounded-2xl flex flex-col overflow-hidden ${className}`}
    >
      {/* Header Info & Playback Controls */}
      <div className="p-4 bg-[#1c1c1c] border-b border-[#3d3d3d] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#9bf73c]">
            Danh sách phát
          </span>
          <span className="text-xs font-mono text-[#8a8a8a]">
            {total > 0 ? `${currentIndex + 1} / ${total}` : "0 / 0"}
          </span>
        </div>
        <h3 className="text-sm font-bold text-[#ececec] truncate">
          {playlist.playlistName}
        </h3>
        {playlist.playlistDescription && (
          <p className="text-xs text-[#8a8a8a] truncate">
            {playlist.playlistDescription}
          </p>
        )}

        {(onPrev || onNext || onToggleLoop) && (
          <div className="pt-1 flex items-center gap-2">
            {onPrev && (
              <button
                type="button"
                disabled={!canPrev}
                onClick={onPrev}
                className="p-1.5 rounded-lg bg-[#2d2d2d] border border-[#525252] text-[#ececec] hover:bg-[#3d3d3d] disabled:opacity-40 transition-colors cursor-pointer"
                aria-label="Video trước"
                title="Video trước"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
            )}
            {onNext && (
              <button
                type="button"
                disabled={!canNext}
                onClick={onNext}
                className="p-1.5 rounded-lg bg-[#2d2d2d] border border-[#525252] text-[#ececec] hover:bg-[#3d3d3d] disabled:opacity-40 transition-colors cursor-pointer"
                aria-label="Video tiếp theo"
                title="Video tiếp theo"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleLoop && (
              <button
                type="button"
                onClick={onToggleLoop}
                className={`ml-auto flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                  loop
                    ? "bg-[#9bf73c] text-[#1c1c1c] border-[#9bf73c]"
                    : "bg-[#2d2d2d] text-[#d4d4d4] border-[#525252] hover:bg-[#3d3d3d]"
                }`}
                aria-label="Lặp lại danh sách phát"
              >
                <Repeat className="w-3 h-3" />
                <span>Lặp lại</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Video Items List */}
      <div className="overflow-y-auto divide-y divide-[#2d2d2d] max-h-[600px] flex-1">
        {playlist.videos.map((video: PlaylistVideoItem, index: number) => {
          const isPlaying = index === currentIndex;
          const thumbUrl =
            videoService.resolveMediaUrl(video.thumbnail) || FALLBACK_THUMBNAIL;
          const durationValue = video.duration ?? video.durationSeconds;

          return (
            <div
              key={video.videoId || index}
              onClick={() => onSelectVideo(index)}
              className={`flex items-center gap-3 p-3 transition-colors cursor-pointer select-none ${
                isPlaying
                  ? "bg-[#2d2d2d] border-l-4 border-l-[#9bf73c]"
                  : "hover:bg-[#1c1c1c] text-[#8a8a8a]"
              }`}
            >
              {/* Index or Playing indicator */}
              <div className="w-5 text-center shrink-0">
                {isPlaying ? (
                  <div className="flex items-center justify-center gap-0.5">
                    <span className="w-1 h-3 bg-[#9bf73c] animate-pulse rounded-full" />
                    <span className="w-1 h-4 bg-[#9bf73c] animate-pulse rounded-full delay-75" />
                    <span className="w-1 h-2 bg-[#9bf73c] animate-pulse rounded-full delay-150" />
                  </div>
                ) : (
                  <span className="text-xs font-mono text-[#8a8a8a]">
                    {index + 1}
                  </span>
                )}
              </div>

              {/* Thumbnail */}
              <div className="relative w-24 aspect-video rounded-lg overflow-hidden bg-black shrink-0 border border-[#3d3d3d]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={thumbUrl}
                  alt={video.title}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-1 right-1 px-1 py-0.2 bg-black/80 text-[9px] font-mono rounded-sm text-[#ececec]">
                  {formatDuration(durationValue)}
                </span>
              </div>

              {/* Title & Metadata */}
              <div className="min-w-0 flex-1">
                <h4
                  className={`text-xs font-semibold line-clamp-2 leading-snug ${
                    isPlaying ? "text-[#9bf73c]" : "text-[#d4d4d4]"
                  }`}
                >
                  {video.title}
                </h4>
                <div className="flex items-center gap-2 mt-1 text-[10px] text-[#8a8a8a]">
                  <span>{video.views?.toLocaleString() || 0} lượt xem</span>
                </div>
              </div>

              {/* Owner reorder & remove controls */}
              {isOwner && (onMoveVideo || onRemoveVideo) && (
                <div
                  className="flex flex-col gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {onMoveVideo && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => onMoveVideo(index, "up")}
                        className="p-1 rounded-sm bg-[#1c1c1c] hover:bg-[#3d3d3d] text-[#d4d4d4] disabled:opacity-30 cursor-pointer"
                        aria-label="Di chuyển lên"
                        title="Di chuyển lên"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={index === total - 1}
                        onClick={() => onMoveVideo(index, "down")}
                        className="p-1 rounded-sm bg-[#1c1c1c] hover:bg-[#3d3d3d] text-[#d4d4d4] disabled:opacity-30 cursor-pointer"
                        aria-label="Di chuyển xuống"
                        title="Di chuyển xuống"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  {onRemoveVideo && (
                    <button
                      type="button"
                      onClick={() => onRemoveVideo(video.videoId)}
                      className="p-1 rounded-sm bg-[#1c1c1c] hover:bg-[#ff5c5c]/20 text-[#ff5c5c] flex items-center justify-center cursor-pointer"
                      aria-label="Gỡ khỏi danh sách phát"
                      title="Gỡ khỏi danh sách phát"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import axios from "axios";
import {
  AlertCircle,
  Bookmark,
  Clock,
  Flag,
  Loader2,
  Lock,
  RotateCcw,
  Share2,
} from "lucide-react";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import { HlsVideoPlayer } from "@/components/video/hls-video-player";
import { VideoLikeButton } from "@/components/video/video-like-button";
import { VideoShareModal } from "@/components/video/video-share-modal";
import { AddToPlaylistModal } from "@/components/video/add-to-playlist-modal";
import { PlaylistPlayerSidebar } from "@/components/playlist/playlist-player-sidebar";
import { WatchRecommendationsSidebar } from "@/components/recommendation/watch-recommendations-sidebar";
import { DiscussionForum } from "@/components/discussion/discussion-forum";
import { ReportModal } from "@/components/interaction/report-modal";
import { SubscribeButton } from "@/components/channel/subscribe-button";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { channelService } from "@/services/channel.service";
import { WatchVideoRes } from "@/types/video";
import { PlaylistRes } from "@/types/playlist";
import { ChannelDetailRes, FollowStatusRes } from "@/types/channel";

interface WatchErrorState {
  status?: number;
  message: string;
}

function getChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function WatchVideoFallback() {
  return (
    <div className="min-h-screen flex flex-col bg-[#141414] text-[#ececec]">
      <div className="h-14 border-b border-[#2d2d2d] bg-[#141414]" />
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-[#9bf73c] animate-spin" />
          <span className="text-xs text-[#8a8a8a]">Đang tải trình phát...</span>
        </div>
      </div>
    </div>
  );
}

function WatchVideoContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  const videoId = Array.isArray(params?.id)
    ? params.id[0]
    : (params?.id as string) || "";
  const listId = searchParams.get("list");

  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [video, setVideo] = useState<WatchVideoRes | null>(null);
  const [channel, setChannel] = useState<ChannelDetailRes | null>(null);
  const [followersCount, setFollowersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<WatchErrorState | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Playlist context (?list=<playlistId>)
  const [playlist, setPlaylist] = useState<PlaylistRes | null>(null);
  const [playlistLoop, setPlaylistLoop] = useState(false);

  // Modals
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  useEffect(() => {
    if (!videoId) return;
    let isMounted = true;

    const loadWatchData = async () => {
      setLoading(true);
      setErrorState(null);
      try {
        const watched = await videoService.watchVideo(videoId);
        if (!isMounted) return;
        setVideo(watched);

        if (watched.channel) {
          setChannel({
            channelId: watched.channel.channelId,
            ownerId: watched.channel.ownerId,
            name: watched.channel.name,
            handle: watched.channel.handle,
            bio: "",
            avatarUrl: watched.channel.avatarUrl,
            bannerUrl: "",
            stats: {
              followersCount: watched.channel.followersCount,
              videosCount: 0,
            },
            isFollowedByViewer: watched.channel.isFollowedByViewer,
          });
          setFollowersCount(watched.channel.followersCount);
        } else {
          try {
            const channelInfo = await channelService.getChannel(
              watched.authorId,
            );
            if (!isMounted) return;
            setChannel(channelInfo);
            setFollowersCount(channelInfo.stats.followersCount);
          } catch {
            if (!isMounted) return;
            setChannel(null);
          }
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        const status = axios.isAxiosError(err)
          ? err.response?.status
          : undefined;
        let fallback = "Không thể tải video.";
        if (status === 403) {
          fallback =
            "Video này đang ở chế độ riêng tư hoặc chưa đến thời gian phát hành.";
        } else if (status === 404) {
          fallback = "Video không tồn tại hoặc đã bị xóa.";
        } else if (status === 409) {
          fallback =
            "Video đang được xử lý chuyển mã HLS. Vui lòng thử lại sau ít phút.";
        }
        setErrorState({
          status,
          message: extractVideoErrorMessage(err, fallback),
        });
        setVideo(null);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadWatchData();
    return () => {
      isMounted = false;
    };
  }, [videoId, reloadNonce]);

  useEffect(() => {
    if (!listId) return;
    let isMounted = true;

    videoService
      .getPlaylist(listId)
      .then((res) => {
        if (isMounted) setPlaylist(res);
      })
      .catch(() => {
        if (isMounted) setPlaylist(null);
      });

    return () => {
      isMounted = false;
    };
  }, [listId]);

  const activePlaylist =
    listId && playlist?.playlistId === listId ? playlist : null;

  const currentPlaylistIndex =
    activePlaylist && videoId
      ? Math.max(
          0,
          activePlaylist.videos.findIndex((item) => item.videoId === videoId),
        )
      : 0;

  const navigateToPlaylistIndex = useCallback(
    (index: number) => {
      if (!playlist || !listId) return;
      const target = playlist.videos[index];
      if (!target) return;
      router.push(
        `/watch/${target.videoId}?list=${encodeURIComponent(listId)}`,
      );
    },
    [playlist, listId, router],
  );

  const handleVideoEnded = useCallback(() => {
    if (!playlist || !listId || playlist.videos.length === 0) return;
    const total = playlist.videos.length;
    if (currentPlaylistIndex < total - 1) {
      navigateToPlaylistIndex(currentPlaylistIndex + 1);
    } else if (playlistLoop && total > 0) {
      navigateToPlaylistIndex(0);
    }
  }, [
    playlist,
    listId,
    currentPlaylistIndex,
    playlistLoop,
    navigateToPlaylistIndex,
  ]);

  const handlePrevPlaylistVideo = useCallback(() => {
    if (!playlist || playlist.videos.length === 0) return;
    if (currentPlaylistIndex > 0) {
      navigateToPlaylistIndex(currentPlaylistIndex - 1);
    } else if (playlistLoop) {
      navigateToPlaylistIndex(playlist.videos.length - 1);
    }
  }, [playlist, currentPlaylistIndex, playlistLoop, navigateToPlaylistIndex]);

  const handleNextPlaylistVideo = useCallback(() => {
    if (!playlist || playlist.videos.length === 0) return;
    if (currentPlaylistIndex < playlist.videos.length - 1) {
      navigateToPlaylistIndex(currentPlaylistIndex + 1);
    } else if (playlistLoop) {
      navigateToPlaylistIndex(0);
    }
  }, [playlist, currentPlaylistIndex, playlistLoop, navigateToPlaylistIndex]);

  const authorDisplayName = channel?.name || "Tác giả MyCast";
  const authorHandleHref = channel?.handle
    ? `/channel/${encodeURIComponent(channel.handle)}`
    : video?.authorId
      ? `/channel/${video.authorId}`
      : "/";

  return (
    <div className="min-h-screen flex flex-col bg-[#141414] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Main Column (8 cols) */}
            <div className="lg:col-span-8 space-y-5">
              {loading ? (
                <div className="rounded-2xl border border-[#525252] bg-[#2d2d2d] aspect-video flex flex-col items-center justify-center gap-3">
                  <Loader2 className="w-8 h-8 text-[#9bf73c] animate-spin" />
                </div>
              ) : errorState || !video ? (
                <div className="rounded-2xl border border-[#525252] bg-[#2d2d2d] p-8 sm:p-12 text-center space-y-4">
                  <div className="mx-auto w-14 h-14 rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center">
                    {errorState?.status === 403 ? (
                      <Lock className="w-6 h-6 text-[#f7c93c]" />
                    ) : errorState?.status === 409 ? (
                      <Clock className="w-6 h-6 text-[#9bf73c]" />
                    ) : (
                      <AlertCircle className="w-6 h-6 text-[#ff5c5c]" />
                    )}
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h1 className="text-lg font-bold text-[#ececec]">
                      {errorState?.status === 403
                        ? "Không có quyền xem video"
                        : errorState?.status === 409
                          ? "Video đang được xử lý"
                          : "Không tìm thấy video"}
                    </h1>
                    <p className="text-sm text-[#8a8a8a]">
                      {errorState?.message || "Không thể phát video này."}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    {errorState?.status === 409 && (
                      <button
                        type="button"
                        onClick={() => setReloadNonce((n) => n + 1)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Kiểm tra lại
                      </button>
                    )}
                    {errorState?.status === 403 && (
                      <Link
                        href={`/login?redirect=/watch/${videoId}`}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors"
                      >
                        Đăng nhập
                      </Link>
                    )}
                    <Link
                      href="/"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1c1c1c] hover:bg-[#3d3d3d] border border-[#525252] text-[#ececec] text-xs font-semibold transition-colors"
                    >
                      Về trang chủ
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {/* Player & Info Card */}
                  <div className="rounded-2xl border border-[#525252] bg-[#2d2d2d] overflow-hidden shadow-2xl">
                    <HlsVideoPlayer
                      src={video.videoFile}
                      poster={video.thumbnail}
                      storyboardVttUrl={video.storyboardVttUrl}
                      autoPlay
                      onEnded={handleVideoEnded}
                    />

                    {/* Video Info */}
                    <div className="p-4 sm:p-5 space-y-4">
                      <h1 className="text-base sm:text-lg font-bold text-[#ececec] leading-snug">
                        {video.title}
                      </h1>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-[#525252]">
                        {/* Channel Info */}
                        <div className="flex items-center gap-3">
                          <Link
                            href={authorHandleHref}
                            className="w-10 h-10 rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center font-bold text-xs text-[#9bf73c] shrink-0 overflow-hidden"
                          >
                            {channel?.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={channel.avatarUrl}
                                alt={authorDisplayName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              getChannelInitials(authorDisplayName)
                            )}
                          </Link>
                          <div>
                            <Link
                              href={authorHandleHref}
                              className="font-semibold text-sm text-[#ececec] hover:text-[#9bf73c] transition-colors block"
                            >
                              {authorDisplayName}
                            </Link>
                            <span className="text-[11px] text-[#8a8a8a] block">
                              {followersCount.toLocaleString("vi-VN")} người
                              đăng ký
                            </span>
                          </div>
                          {channel && (
                            <SubscribeButton
                              channelId={channel.channelId}
                              ownerId={channel.ownerId}
                              initialFollowing={Boolean(
                                channel.isFollowedByViewer,
                              )}
                              initialFollowersCount={followersCount}
                              onFollowChange={(status: FollowStatusRes) => {
                                setFollowersCount(status.followersCount);
                                setChannel((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        isFollowedByViewer: status.isFollowing,
                                        stats: {
                                          ...prev.stats,
                                          followersCount: status.followersCount,
                                        },
                                      }
                                    : prev,
                                );
                              }}
                              className="ml-2"
                            />
                          )}
                        </div>

                        {/* Actions: Like, Share, Save, Report */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <VideoLikeButton
                            videoId={video.videoId}
                            initialLiked={false}
                            initialLikesCount={video.likesCount || 0}
                          />

                          <button
                            type="button"
                            onClick={() => setIsShareOpen(true)}
                            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c1c1c] hover:bg-[#3d3d3d] text-[#ececec] text-xs font-semibold border border-[#525252] transition-colors cursor-pointer"
                          >
                            <Share2 className="w-4 h-4 text-[#8a8a8a]" />
                            <span>Chia sẻ</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setIsSaveOpen(true)}
                            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c1c1c] hover:bg-[#3d3d3d] text-[#ececec] text-xs font-semibold border border-[#525252] transition-colors cursor-pointer"
                          >
                            <Bookmark className="w-4 h-4 text-[#9bf73c]" />
                            <span>Lưu</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setIsReportModalOpen(true)}
                            aria-label="Báo cáo video"
                            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1c1c1c] hover:bg-[#3d3d3d] text-[#ececec] text-xs font-semibold border border-[#525252] transition-colors cursor-pointer"
                          >
                            <Flag className="w-4 h-4 text-[#8a8a8a]" />
                            <span>Báo cáo</span>
                          </button>
                        </div>
                      </div>

                      {/* Video Description */}
                      <div className="p-3.5 rounded-xl bg-[#1c1c1c] border border-[#3d3d3d] text-xs text-[#d4d4d4] leading-relaxed space-y-1.5">
                        <div className="flex items-center gap-3 font-mono text-[#8a8a8a] text-[11px]">
                          <span>
                            {(video.views ?? 0).toLocaleString("vi-VN")} lượt
                            xem
                          </span>
                          {video.createdAt && (
                            <>
                              <span>•</span>
                              <span>
                                {new Date(video.createdAt).toLocaleDateString(
                                  "vi-VN",
                                )}
                              </span>
                            </>
                          )}
                        </div>
                        {video.description && (
                          <p className="whitespace-pre-line">
                            {video.description}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Discussion Forum */}
                  <DiscussionForum
                    videoId={video.videoId}
                    videoAuthorId={video.authorId}
                  />

                  {/* Modals */}
                  <VideoShareModal
                    videoId={video.videoId}
                    videoTitle={video.title}
                    isOpen={isShareOpen}
                    onClose={() => setIsShareOpen(false)}
                  />

                  <AddToPlaylistModal
                    videoId={video.videoId}
                    isOpen={isSaveOpen}
                    onClose={() => setIsSaveOpen(false)}
                  />

                  <ReportModal
                    isOpen={isReportModalOpen}
                    onClose={() => setIsReportModalOpen(false)}
                    targetType="VIDEO"
                    targetId={video.videoId}
                    targetLabel={video.title}
                  />
                </>
              )}
            </div>

            {/* Right Column (4 cols): Playlist Sidebar when ?list= is active, else Up Next */}
            <div className="lg:col-span-4 space-y-4">
              {activePlaylist && listId ? (
                <PlaylistPlayerSidebar
                  playlist={activePlaylist}
                  currentIndex={currentPlaylistIndex}
                  onSelectVideo={navigateToPlaylistIndex}
                  loop={playlistLoop}
                  onToggleLoop={() => setPlaylistLoop((prev) => !prev)}
                  onPrev={handlePrevPlaylistVideo}
                  onNext={handleNextPlaylistVideo}
                />
              ) : (
                <WatchRecommendationsSidebar videoId={videoId} />
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default function WatchVideoPage() {
  return (
    <Suspense fallback={<WatchVideoFallback />}>
      <WatchVideoContent />
    </Suspense>
  );
}

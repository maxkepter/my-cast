"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bookmark,
  Loader2,
  Pencil,
  RotateCcw,
  Share2,
  Trash2,
  VideoOff,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import { HlsVideoPlayer } from "@/components/video/hls-video-player";
import { PlaylistPlayerSidebar } from "@/components/playlist/playlist-player-sidebar";
import { WatchRecommendationsSidebar } from "@/components/recommendation/watch-recommendations-sidebar";
import { DiscussionForum } from "@/components/discussion/discussion-forum";
import { SubscribeButton } from "@/components/channel/subscribe-button";
import { EditPlaylistDialog } from "@/components/playlist/edit-playlist-dialog";
import { DeletePlaylistDialog } from "@/components/playlist/delete-playlist-dialog";
import { VideoLikeButton } from "@/components/video/video-like-button";
import { VideoShareModal } from "@/components/video/video-share-modal";
import { AddToPlaylistModal } from "@/components/video/add-to-playlist-modal";
import { EditVideoModal } from "@/components/video/edit-video-modal";
import { DeleteVideoDialog } from "@/components/video/delete-video-dialog";
import {
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { channelService } from "@/services/channel.service";
import { PlaylistRes, PlaylistVideoItem } from "@/types/playlist";
import { VideoRes, WatchVideoRes } from "@/types/video";
import { ChannelDetailRes, FollowStatusRes } from "@/types/channel";

function getChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function WatchPlaylistPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const playlistId = resolvedParams.id;
  const router = useRouter();
  const { user } = useAuth();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [playlist, setPlaylist] = useState<PlaylistRes | null>(null);
  const [loading, setLoading] = useState(true);
  const [playlistError, setPlaylistError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [loop, setLoop] = useState(false);

  // Active video HLS watch state
  const [watchedVideo, setWatchedVideo] = useState<WatchVideoRes | null>(null);
  const [channel, setChannel] = useState<ChannelDetailRes | null>(null);
  const [followersCount, setFollowersCount] = useState(0);
  const [watchLoading, setWatchLoading] = useState(false);
  const [watchError, setWatchError] = useState<string | null>(null);
  const [watchReloadNonce, setWatchReloadNonce] = useState(0);

  // Playlist management dialogs
  const [isEditPlaylistOpen, setIsEditPlaylistOpen] = useState(false);
  const [isDeletePlaylistOpen, setIsDeletePlaylistOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Video modals state
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditVideoOpen, setIsEditVideoOpen] = useState(false);
  const [isDeleteVideoOpen, setIsDeleteVideoOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const loadPlaylist = async () => {
      setLoading(true);
      setPlaylistError(null);
      try {
        const res = await videoService.getPlaylist(playlistId);
        if (!isMounted) return;
        setPlaylist(res);
      } catch (err: unknown) {
        if (!isMounted) return;
        setPlaylistError(
          extractVideoErrorMessage(
            err,
            "Danh sách phát này không tồn tại hoặc bạn không có quyền truy cập.",
          ),
        );
        setPlaylist(null);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadPlaylist();
    return () => {
      isMounted = false;
    };
  }, [playlistId]);

  const currentVideo: PlaylistVideoItem | undefined =
    playlist?.videos[currentIndex];
  const currentVideoId = currentVideo?.videoId;

  useEffect(() => {
    if (!currentVideoId) return;

    let isMounted = true;
    const loadWatchVideo = async () => {
      setWatchLoading(true);
      setWatchError(null);
      try {
        const res = await videoService.watchVideo(currentVideoId);
        if (!isMounted) return;
        setWatchedVideo(res);

        if (res.channel) {
          setChannel({
            channelId: res.channel.channelId,
            ownerId: res.channel.ownerId,
            name: res.channel.name,
            handle: res.channel.handle,
            bio: "",
            avatarUrl: res.channel.avatarUrl,
            bannerUrl: "",
            stats: {
              followersCount: res.channel.followersCount,
              videosCount: 0,
            },
            isFollowedByViewer: res.channel.isFollowedByViewer,
          });
          setFollowersCount(res.channel.followersCount);
        } else {
          try {
            const channelInfo = await channelService.getChannel(res.authorId);
            if (!isMounted) return;
            setChannel(channelInfo);
            setFollowersCount(channelInfo.stats.followersCount);
          } catch {
            if (!isMounted) return;
            setChannel(null);
            setFollowersCount(0);
          }
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setWatchedVideo(null);
        setChannel(null);
        setFollowersCount(0);
        setWatchError(
          extractVideoErrorMessage(err, "Không thể phát video này."),
        );
      } finally {
        if (isMounted) setWatchLoading(false);
      }
    };

    void loadWatchVideo();
    return () => {
      isMounted = false;
    };
  }, [currentVideoId, watchReloadNonce]);

  const handleVideoEnded = useCallback(() => {
    if (!playlist || playlist.videos.length === 0) return;
    if (currentIndex < playlist.videos.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else if (loop) {
      setCurrentIndex(0);
    }
  }, [playlist, currentIndex, loop]);

  const handlePrev = useCallback(() => {
    if (!playlist || playlist.videos.length === 0) return;
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    } else if (loop) {
      setCurrentIndex(playlist.videos.length - 1);
    }
  }, [playlist, currentIndex, loop]);

  const handleNext = useCallback(() => {
    if (!playlist || playlist.videos.length === 0) return;
    if (currentIndex < playlist.videos.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else if (loop) {
      setCurrentIndex(0);
    }
  }, [playlist, currentIndex, loop]);

  const handleMoveVideo = async (index: number, direction: "up" | "down") => {
    if (!playlist) return;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= playlist.videos.length) return;

    const currentPlayingId = playlist.videos[currentIndex]?.videoId;
    const reordered = [...playlist.videos];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setActionError(null);
    try {
      const updated = await videoService.updatePlaylist(playlist.playlistId, {
        videoIds: reordered.map((v) => v.videoId),
      });
      setPlaylist(updated);
      if (currentPlayingId) {
        const nextIdx = updated.videos.findIndex(
          (v) => v.videoId === currentPlayingId,
        );
        if (nextIdx >= 0) {
          setCurrentIndex(nextIdx);
        }
      }
    } catch (err: unknown) {
      setActionError(
        extractVideoErrorMessage(err, "Không thể sắp xếp lại danh sách phát."),
      );
    }
  };

  const handleRemoveVideo = async (videoId: string) => {
    if (!playlist) return;
    setActionError(null);
    try {
      const updated = await videoService.removeVideoFromPlaylist(
        playlist.playlistId,
        videoId,
      );
      setPlaylist(updated);
      if (updated.videos.length === 0) {
        setCurrentIndex(0);
      } else if (currentIndex >= updated.videos.length) {
        setCurrentIndex(updated.videos.length - 1);
      }
    } catch (err: unknown) {
      setActionError(
        extractVideoErrorMessage(
          err,
          "Không thể gỡ video khỏi danh sách phát.",
        ),
      );
    }
  };

  const handleVideoDeleted = (deletedVideoId: string) => {
    setPlaylist((prev) => {
      if (!prev) return null;
      const updatedVideos = prev.videos.filter(
        (v) => v.videoId !== deletedVideoId,
      );
      return {
        ...prev,
        videos: updatedVideos,
        videoCount: updatedVideos.length,
      };
    });
    if (playlist && currentIndex >= playlist.videos.length - 1) {
      setCurrentIndex(Math.max(0, playlist.videos.length - 2));
    }
  };

  const isPlaylistOwner = Boolean(
    user?.userId && playlist?.authorId && user.userId === playlist.authorId,
  );
  const isVideoAuthor = Boolean(
    user?.userId && currentVideo && user.userId === currentVideo.authorId,
  );

  const authorDisplayName = channel?.name || "Tác giả MyCast";
  const authorHandleHref = channel?.handle
    ? `/channel/${encodeURIComponent(channel.handle)}`
    : currentVideo?.authorId
      ? `/channel/${currentVideo.authorId}`
      : "/";

  const currentVideoResForEdit: VideoRes | null = currentVideo
    ? {
        videoId: currentVideo.videoId,
        authorId: currentVideo.authorId,
        title: watchedVideo?.title ?? currentVideo.title,
        description: watchedVideo?.description ?? currentVideo.description,
        thumbnail: watchedVideo?.thumbnail ?? currentVideo.thumbnail,
        videoFile: watchedVideo?.videoFile ?? currentVideo.videoFile,
        views: watchedVideo?.views ?? currentVideo.views,
        likesCount: watchedVideo?.likesCount ?? currentVideo.likesCount,
        sharesCount: watchedVideo?.sharesCount ?? currentVideo.sharesCount,
      }
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#141414] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 overflow-y-auto py-6 px-4 sm:px-6 lg:px-8">
          {loading ? (
            <div className="min-h-[60vh] flex items-center justify-center p-4">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="w-8 h-8 text-[#9bf73c] animate-spin" />
                <span className="text-xs text-[#8a8a8a]">
                  Đang tải danh sách phát...
                </span>
              </div>
            </div>
          ) : !playlist ? (
            <div className="min-h-[60vh] flex items-center justify-center p-4">
              <div className="text-center space-y-3 max-w-sm bg-[#2d2d2d] border border-[#525252] rounded-2xl p-6">
                <AlertCircle className="w-10 h-10 text-[#ff5c5c] mx-auto" />
                <h2 className="text-lg font-bold text-[#ececec]">
                  Không tìm thấy danh sách phát
                </h2>
                <p className="text-xs text-[#8a8a8a]">
                  {playlistError ||
                    "Danh sách phát này không tồn tại hoặc bạn không có quyền truy cập."}
                </p>
                <Link
                  href="/playlists"
                  className="inline-block px-5 py-2 bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold rounded-xl transition-colors"
                >
                  Về danh sách phát
                </Link>
              </div>
            </div>
          ) : (
            <div className="max-w-7xl mx-auto space-y-6">
              {/* Navigation Breadcrumb & Playlist Owner Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#8a8a8a]">
                  <Link
                    href="/playlists"
                    className="hover:text-[#9bf73c] transition-colors"
                  >
                    Danh sách phát
                  </Link>
                  <span>/</span>
                  <span className="text-[#d4d4d4] font-medium truncate max-w-xs">
                    {playlist.playlistName}
                  </span>
                </div>

                {isPlaylistOwner && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditPlaylistOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2d2d2d] hover:bg-[#3d3d3d] border border-[#525252] text-xs font-semibold text-[#ececec] transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#9bf73c]" />
                      Sửa danh sách
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDeletePlaylistOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#2d2d2d] hover:bg-[#ff5c5c]/15 border border-[#525252] hover:border-[#ff5c5c]/50 text-xs font-semibold text-[#ff5c5c] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xóa danh sách
                    </button>
                  </div>
                )}
              </div>

              {actionError && (
                <div className="p-3 rounded-xl bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 text-xs text-[#ff5c5c] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              {/* 2 Columns Layout: Player (Left) + Playlist Sidebar (Right) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Main Video Player Column (8 cols) */}
                <div className="lg:col-span-8 space-y-4">
                  {currentVideo ? (
                    <>
                      {watchLoading ? (
                        <div className="aspect-video w-full bg-[#2d2d2d] border border-[#525252] rounded-2xl flex flex-col items-center justify-center gap-3">
                          <Loader2 className="w-8 h-8 text-[#9bf73c] animate-spin" />
                        </div>
                      ) : watchError || !watchedVideo ? (
                        <div className="aspect-video w-full bg-[#2d2d2d] border border-[#525252] rounded-2xl flex flex-col items-center justify-center p-6 text-center space-y-3">
                          <AlertCircle className="w-9 h-9 text-[#ff5c5c]" />
                          <h3 className="text-sm font-bold text-[#ececec]">
                            Không thể phát video này
                          </h3>
                          <p className="text-xs text-[#8a8a8a] max-w-md">
                            {watchError || "Video chưa sẵn sàng để phát."}
                          </p>
                          <button
                            type="button"
                            onClick={() => setWatchReloadNonce((n) => n + 1)}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Thử lại
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-2xl overflow-hidden border border-[#525252] bg-black shadow-2xl">
                          <HlsVideoPlayer
                            src={watchedVideo.videoFile}
                            poster={
                              watchedVideo.thumbnail ?? currentVideo.thumbnail
                            }
                            storyboardVttUrl={watchedVideo.storyboardVttUrl}
                            autoPlay
                            onEnded={handleVideoEnded}
                          />
                        </div>
                      )}

                      {/* Video Metadata Header */}
                      <div className="space-y-4">
                        <h1 className="text-xl sm:text-2xl font-extrabold text-[#ececec] leading-tight">
                          {watchedVideo?.title ?? currentVideo.title}
                        </h1>

                        {/* Channel Owner Bar & Actions */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#3d3d3d]">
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
                                          isFollowedByViewer:
                                            status.isFollowing,
                                          stats: {
                                            ...prev.stats,
                                            followersCount:
                                              status.followersCount,
                                          },
                                        }
                                      : prev,
                                  );
                                }}
                                className="ml-2"
                              />
                            )}
                          </div>

                          {/* Action buttons bar */}
                          <div className="flex items-center gap-2 flex-wrap">
                            <VideoLikeButton
                              videoId={currentVideo.videoId}
                              initialLiked={false}
                              initialLikesCount={
                                watchedVideo?.likesCount ??
                                currentVideo.likesCount ??
                                0
                              }
                            />

                            <button
                              type="button"
                              onClick={() => setIsShareOpen(true)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#525252] bg-[#2d2d2d] text-[#d4d4d4] hover:border-[#8a8a8a] hover:bg-[#3d3d3d] transition-all text-xs font-semibold cursor-pointer active:scale-95"
                            >
                              <Share2 className="w-4 h-4" />
                              Chia sẻ
                            </button>

                            <button
                              type="button"
                              onClick={() => setIsAddOpen(true)}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#525252] bg-[#2d2d2d] text-[#d4d4d4] hover:border-[#8a8a8a] hover:bg-[#3d3d3d] transition-all text-xs font-semibold cursor-pointer active:scale-95"
                            >
                              <Bookmark className="w-4 h-4 text-[#9bf73c]" />
                              Lưu
                            </button>

                            {/* Original Video Author Actions ONLY */}
                            {isVideoAuthor && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setIsEditVideoOpen(true)}
                                  title="Chỉnh sửa video"
                                  className="p-2 rounded-full border border-[#525252] bg-[#2d2d2d] text-[#8a8a8a] hover:text-[#9bf73c] hover:border-[#9bf73c] transition-all cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setIsDeleteVideoOpen(true)}
                                  title="Xóa video"
                                  className="p-2 rounded-full border border-[#525252] bg-[#2d2d2d] text-[#8a8a8a] hover:text-[#ff5c5c] hover:border-[#ff5c5c] transition-all cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="p-4 bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl text-xs text-[#d4d4d4] leading-relaxed space-y-1.5">
                          <div className="flex items-center gap-3 text-[#8a8a8a] font-mono text-[11px]">
                            <span>
                              {(
                                watchedVideo?.views ??
                                currentVideo.views ??
                                0
                              ).toLocaleString("vi-VN")}{" "}
                              lượt xem
                            </span>
                            <span>•</span>
                            <span>
                              Video {currentIndex + 1} trên{" "}
                              {playlist.videos.length}
                            </span>
                          </div>
                          {(watchedVideo?.description ??
                            currentVideo.description) && (
                            <p className="whitespace-pre-line">
                              {watchedVideo?.description ??
                                currentVideo.description}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Discussion Forum */}
                      <DiscussionForum
                        videoId={currentVideo.videoId}
                        videoAuthorId={currentVideo.authorId}
                      />
                    </>
                  ) : (
                    <div className="aspect-video w-full bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl flex flex-col items-center justify-center p-8 text-center space-y-3">
                      <VideoOff className="w-12 h-12 text-[#8a8a8a]" />
                      <h3 className="text-sm font-bold text-[#ececec]">
                        Danh sách phát này chưa có video nào
                      </h3>
                      <p className="text-xs text-[#8a8a8a]">
                        Hãy thêm video vào danh sách để bắt đầu thưởng thức.
                      </p>
                      <Link
                        href="/playlists"
                        className="px-4 py-2 bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold rounded-xl transition-colors"
                      >
                        Quay lại danh sách
                      </Link>
                    </div>
                  )}
                </div>

                {/* Playlist Sidebar Column (4 cols) */}
                <div className="lg:col-span-4 space-y-5">
                  <PlaylistPlayerSidebar
                    playlist={playlist}
                    currentIndex={currentIndex}
                    onSelectVideo={(idx) => setCurrentIndex(idx)}
                    loop={loop}
                    onToggleLoop={() => setLoop((prev) => !prev)}
                    onPrev={handlePrev}
                    onNext={handleNext}
                    isOwner={isPlaylistOwner}
                    onMoveVideo={handleMoveVideo}
                    onRemoveVideo={handleRemoveVideo}
                  />
                  {currentVideo && (
                    <WatchRecommendationsSidebar
                      videoId={currentVideo.videoId}
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Playlist Management Dialogs */}
      {playlist && (
        <>
          <EditPlaylistDialog
            isOpen={isEditPlaylistOpen}
            playlist={playlist}
            onClose={() => setIsEditPlaylistOpen(false)}
            onUpdated={(updated) => setPlaylist(updated)}
          />

          <DeletePlaylistDialog
            isOpen={isDeletePlaylistOpen}
            playlist={playlist}
            onClose={() => setIsDeletePlaylistOpen(false)}
            onDeleted={() => router.push("/playlists")}
          />
        </>
      )}

      {/* Video Modals & Dialogs */}
      {currentVideo && (
        <>
          <VideoShareModal
            videoId={currentVideo.videoId}
            videoTitle={watchedVideo?.title ?? currentVideo.title}
            isOpen={isShareOpen}
            onClose={() => setIsShareOpen(false)}
          />

          <AddToPlaylistModal
            videoId={currentVideo.videoId}
            isOpen={isAddOpen}
            onClose={() => setIsAddOpen(false)}
          />

          {isVideoAuthor && currentVideoResForEdit && (
            <>
              <EditVideoModal
                video={currentVideoResForEdit}
                isOpen={isEditVideoOpen}
                onClose={() => setIsEditVideoOpen(false)}
                onUpdated={(updated) => {
                  setWatchedVideo((prev) =>
                    prev
                      ? {
                          ...prev,
                          title: updated.title,
                          description: updated.description,
                        }
                      : prev,
                  );
                  setPlaylist((prev) => {
                    if (!prev) return null;
                    return {
                      ...prev,
                      videos: prev.videos.map((v) =>
                        v.videoId === updated.videoId
                          ? {
                              ...v,
                              title: updated.title,
                              description: updated.description,
                            }
                          : v,
                      ),
                    };
                  });
                }}
              />

              <DeleteVideoDialog
                videoId={currentVideo.videoId}
                videoTitle={watchedVideo?.title ?? currentVideo.title}
                isOpen={isDeleteVideoOpen}
                onClose={() => setIsDeleteVideoOpen(false)}
                onDeleted={handleVideoDeleted}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Film,
  Globe,
  ListVideo,
  Loader2,
  Plus,
  RotateCcw,
  Settings,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import { YtVideoCard } from "@/components/youtube/yt-video-card";
import { BlockUserButton } from "@/components/interaction/block-user-button";
import { SubscribeButton } from "@/components/channel/subscribe-button";
import { PlaylistCard } from "@/components/playlist/playlist-card";
import { CreatePlaylistDialog } from "@/components/playlist/create-playlist-dialog";
import { EditPlaylistDialog } from "@/components/playlist/edit-playlist-dialog";
import { DeletePlaylistDialog } from "@/components/playlist/delete-playlist-dialog";
import {
  channelService,
  getChannelErrorMessage,
} from "@/services/channel.service";
import {
  AuthorVideoItem,
  extractVideoErrorMessage,
  videoService,
} from "@/services/video.service";
import { ChannelDetailRes, FollowStatusRes } from "@/types/channel";
import { PlaylistRes } from "@/types/playlist";
import { RecommendedVideoItemRes } from "@/types/recommendation";

type ChannelTab = "HOME" | "VIDEOS" | "PLAYLISTS" | "ABOUT";

const CHANNEL_TABS: Array<{ id: ChannelTab; label: string }> = [
  { id: "HOME", label: "Trang chủ" },
  { id: "VIDEOS", label: "Video" },
  { id: "PLAYLISTS", label: "Danh sách phát" },
  { id: "ABOUT", label: "Giới thiệu" },
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeChannelIdentifier(rawHandle: string): string {
  let decoded = rawHandle;
  try {
    decoded = decodeURIComponent(rawHandle);
  } catch {
    decoded = rawHandle;
  }
  const trimmed = decoded.trim();
  if (
    trimmed.startsWith("@") ||
    UUID_REGEX.test(trimmed) ||
    trimmed.startsWith("ch-")
  ) {
    return trimmed;
  }
  return `@${trimmed}`;
}

function getChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function toChannelVideoCardItem(
  video: AuthorVideoItem,
  channel: ChannelDetailRes,
): RecommendedVideoItemRes {
  return {
    videoId: video.videoId,
    authorId: video.authorId,
    title: video.title,
    description: video.description,
    thumbnail: video.thumbnailUrl,
    views: video.views,
    views7d: video.views,
    likesCount: video.likesCount,
    sharesCount: video.sharesCount,
    durationSeconds: video.durationSeconds,
    createdAt: video.createdAt,
    source: "CHANNEL_TRENDING_7D",
    channel: {
      channelId: channel.channelId,
      ownerId: channel.ownerId,
      name: channel.name,
      handle: channel.handle,
      avatarUrl: channel.avatarUrl,
    },
  };
}

export default function ChannelProfilePage() {
  const params = useParams();
  const rawHandle = Array.isArray(params?.handle)
    ? params.handle[0]
    : params?.handle || "";
  const normalizedIdentifier = normalizeChannelIdentifier(rawHandle);

  const { user, isAuthenticated } = useAuth();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<ChannelTab>("HOME");
  const [channel, setChannel] = useState<ChannelDetailRes | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [playlists, setPlaylists] = useState<PlaylistRes[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistsError, setPlaylistsError] = useState<string | null>(null);
  const [videos, setVideos] = useState<AuthorVideoItem[]>([]);
  const [videosLoading, setVideosLoading] = useState(false);
  const [videosError, setVideosError] = useState<string | null>(null);
  const [videosReloadNonce, setVideosReloadNonce] = useState(0);
  const [isCreatePlaylistOpen, setIsCreatePlaylistOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<PlaylistRes | null>(
    null,
  );
  const [deletingPlaylist, setDeletingPlaylist] = useState<PlaylistRes | null>(
    null,
  );

  useEffect(() => {
    let isMounted = true;

    const loadChannel = async () => {
      if (!rawHandle.trim()) {
        setErrorMessage("Không tìm thấy kênh.");
        setChannel(null);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const isMeRoute = rawHandle.trim().toLowerCase() === "me";
        const fetched = isMeRoute
          ? await channelService.getMyChannel()
          : await channelService.getChannel(normalizedIdentifier);
        if (!isMounted) return;
        setChannel(fetched);
      } catch (error: unknown) {
        const isOwnUsernameFallback =
          isAuthenticated &&
          Boolean(user?.username) &&
          rawHandle.trim().replace(/^@/, "").toLowerCase() ===
            user?.username?.trim().toLowerCase();

        if (isOwnUsernameFallback) {
          try {
            const ownChannel = await channelService.getMyChannel();
            if (!isMounted) return;
            setChannel(ownChannel);
            return;
          } catch (ownError: unknown) {
            if (!isMounted) return;
            setErrorMessage(getChannelErrorMessage(ownError));
            setChannel(null);
            return;
          }
        }

        if (!isMounted) return;
        setErrorMessage(getChannelErrorMessage(error));
        setChannel(null);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadChannel();
    return () => {
      isMounted = false;
    };
  }, [normalizedIdentifier, rawHandle, isAuthenticated, user?.username]);

  useEffect(() => {
    if (
      (activeTab !== "HOME" && activeTab !== "VIDEOS") ||
      !channel?.ownerId
    ) {
      return;
    }
    let isMounted = true;
    const loadChannelVideos = async () => {
      setVideosLoading(true);
      setVideosError(null);
      try {
        const res = await videoService.getAuthorVideos(channel.ownerId, 1, 24);
        if (!isMounted) return;
        setVideos(Array.isArray(res.data) ? res.data : []);
      } catch (err: unknown) {
        if (!isMounted) return;
        setVideos([]);
        setVideosError(
          extractVideoErrorMessage(err, "Không thể tải danh sách video của kênh."),
        );
      } finally {
        if (isMounted) setVideosLoading(false);
      }
    };

    void loadChannelVideos();
    return () => {
      isMounted = false;
    };
  }, [activeTab, channel?.ownerId, videosReloadNonce]);

  useEffect(() => {
    if (activeTab !== "PLAYLISTS" || !channel?.ownerId) return;
    let isMounted = true;
    const loadPlaylists = async () => {
      setPlaylistsLoading(true);
      setPlaylistsError(null);
      try {
        const res = await videoService.getPlaylistsByAuthor(
          channel.ownerId,
          1,
          20,
        );
        if (!isMounted) return;
        setPlaylists(res.data);
      } catch (err: unknown) {
        if (!isMounted) return;
        setPlaylistsError(
          extractVideoErrorMessage(err, "Không thể tải danh sách phát."),
        );
      } finally {
        if (isMounted) setPlaylistsLoading(false);
      }
    };

    void loadPlaylists();
    return () => {
      isMounted = false;
    };
  }, [activeTab, channel?.ownerId]);

  const handleFollowChange = (status: FollowStatusRes) => {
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
  };

  const isOwner = Boolean(
    channel && user?.userId && user.userId === channel.ownerId,
  );
  const socialEntries = channel?.socialLinks
    ? Object.entries(channel.socialLinks).filter(
        ([, url]) => typeof url === "string" && url.trim().length > 0,
      )
    : [];

  return (
    <div className="min-h-screen flex flex-col bg-[#141414] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-7xl mx-auto space-y-6">
            {isLoading ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-12 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2
                  className="w-7 h-7 text-[#9bf73c] animate-spin"
                  aria-hidden="true"
                />
                <p className="text-sm text-[#d4d4d4]">
                  Đang tải thông tin kênh...
                </p>
              </div>
            ) : errorMessage || !channel ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-10 max-w-xl mx-auto text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center">
                  <AlertCircle
                    className="w-6 h-6 text-[#ff5c5c]"
                    aria-hidden="true"
                  />
                </div>
                <div className="space-y-1">
                  <h1 className="text-lg font-bold text-[#ececec]">
                    Không thể tải kênh
                  </h1>
                  <p className="text-sm text-[#8a8a8a]">
                    {errorMessage || "Kênh không tồn tại hoặc đã bị ẩn."}
                  </p>
                </div>
                <Link
                  href="/"
                  className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] font-semibold text-sm transition-colors"
                >
                  Về trang chủ
                </Link>
              </div>
            ) : (
              <>
                {/* Header Profile Kênh */}
                <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 pt-4 px-2">
                  <div className="flex items-end gap-4">
                    <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-[#2d2d2d] border-2 border-[#525252] overflow-hidden shadow-2xl shrink-0 flex items-center justify-center">
                      {channel.avatarUrl ? (
                        <img
                          src={channel.avatarUrl}
                          alt={channel.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-2xl font-bold text-[#9bf73c]">
                          {getChannelInitials(channel.name)}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <h1 className="text-xl sm:text-2xl font-bold text-[#ececec]">
                          {channel.name}
                        </h1>
                        <CheckCircle2
                          className="w-5 h-5 text-[#9bf73c] shrink-0"
                          aria-label="Kênh đã xác minh"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#8a8a8a]">
                        <span>{channel.handle}</span>
                        <span>•</span>
                        <span className="text-[#9bf73c]">
                          {channel.stats.followersCount.toLocaleString("vi-VN")}{" "}
                          người đăng ký
                        </span>
                        <span>•</span>
                        <span>
                          {channel.stats.videosCount.toLocaleString("vi-VN")}{" "}
                          video
                        </span>
                      </div>
                      {channel.bio && (
                        <p className="text-xs text-[#d4d4d4] max-w-2xl leading-relaxed pt-1 line-clamp-2">
                          {channel.bio}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {isOwner ? (
                      <Link
                        href="/upload?tab=channel"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#2d2d2d] hover:bg-[#3d3d3d] text-sm font-semibold text-[#ececec] border border-[#525252] transition-colors"
                      >
                        <Settings className="w-4 h-4" aria-hidden="true" />
                        <span>Tùy chỉnh kênh</span>
                      </Link>
                    ) : (
                      <SubscribeButton
                        channelId={channel.channelId}
                        ownerId={channel.ownerId}
                        initialFollowing={Boolean(channel.isFollowedByViewer)}
                        initialFollowersCount={channel.stats.followersCount}
                        onFollowChange={handleFollowChange}
                      />
                    )}
                    <BlockUserButton
                      targetUserId={channel.ownerId}
                      targetLabel={channel.handle || `@${rawHandle}`}
                    />
                  </div>
                </div>

                {/* Tab Navigation */}
                <div
                  role="tablist"
                  aria-label="Mục nội dung kênh"
                  className="flex items-center gap-6 border-b border-[#525252] text-xs font-semibold px-2 overflow-x-auto"
                >
                  {CHANNEL_TABS.map((tab) => {
                    const isActive = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveTab(tab.id)}
                        className={`pb-3 whitespace-nowrap transition-colors ${
                          isActive
                            ? "text-[#9bf73c] border-b-2 border-[#9bf73c]"
                            : "text-[#8a8a8a] hover:text-[#ececec]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                {/* Tab: HOME */}
                {activeTab === "HOME" && (
                  <div className="space-y-6">
                    <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <h2 className="text-sm font-bold text-[#ececec]">
                          Giới thiệu kênh
                        </h2>
                        <p className="text-xs text-[#d4d4d4] leading-relaxed max-w-3xl">
                          {channel.bio ||
                            "Kênh chưa cập nhật mô tả giới thiệu."}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-[#8a8a8a] shrink-0">
                        <div className="flex items-center gap-1.5">
                          <Users
                            className="w-4 h-4 text-[#9bf73c]"
                            aria-hidden="true"
                          />
                          <span>
                            {channel.stats.followersCount.toLocaleString(
                              "vi-VN",
                            )}{" "}
                            người đăng ký
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Film
                            className="w-4 h-4 text-[#9bf73c]"
                            aria-hidden="true"
                          />
                          <span>
                            {channel.stats.videosCount.toLocaleString("vi-VN")}{" "}
                            video
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-[#ececec]">
                          Video mới nhất
                        </h3>
                        {videos.length > 8 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab("VIDEOS")}
                            className="text-xs font-semibold text-[#9bf73c] hover:underline cursor-pointer"
                          >
                            Xem tất cả ({videos.length})
                          </button>
                        )}
                      </div>

                      {videosLoading ? (
                        <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-10 flex flex-col items-center justify-center gap-3">
                          <Loader2 className="w-7 h-7 text-[#9bf73c] animate-spin" />
                          <p className="text-xs text-[#8a8a8a]">
                            Đang tải video của kênh...
                          </p>
                        </div>
                      ) : videosError ? (
                        <div className="rounded-2xl bg-[#1c1c1c] border border-[#ff5c5c]/40 p-8 text-center space-y-3">
                          <AlertCircle className="w-8 h-8 text-[#ff5c5c] mx-auto" />
                          <p className="text-xs text-[#8a8a8a]">
                            {videosError}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              setVideosReloadNonce((prev) => prev + 1)
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Thử lại</span>
                          </button>
                        </div>
                      ) : videos.length === 0 ? (
                        <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-8 text-center space-y-2">
                          <Film
                            className="w-8 h-8 text-[#8a8a8a] mx-auto"
                            aria-hidden="true"
                          />
                          <h4 className="text-sm font-semibold text-[#ececec]">
                            Kênh chưa có video công khai
                          </h4>
                          <p className="text-xs text-[#8a8a8a]">
                            Các video mới xuất bản của {channel.name} sẽ hiển
                            thị tại đây.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                          {videos.slice(0, 8).map((video) => (
                            <YtVideoCard
                              key={video.videoId}
                              video={toChannelVideoCardItem(video, channel)}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Tab: VIDEOS */}
                {activeTab === "VIDEOS" && (
                  <div className="space-y-4">
                    <h2 className="text-sm font-bold text-[#ececec]">
                      Video của {channel.name} ({videos.length})
                    </h2>

                    {videosLoading ? (
                      <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-10 flex flex-col items-center justify-center gap-3">
                        <Loader2 className="w-7 h-7 text-[#9bf73c] animate-spin" />
                        <p className="text-xs text-[#8a8a8a]">
                          Đang tải danh sách video...
                        </p>
                      </div>
                    ) : videosError ? (
                      <div className="rounded-2xl bg-[#1c1c1c] border border-[#ff5c5c]/40 p-8 text-center space-y-3">
                        <AlertCircle className="w-8 h-8 text-[#ff5c5c] mx-auto" />
                        <p className="text-xs text-[#8a8a8a]">{videosError}</p>
                        <button
                          type="button"
                          onClick={() =>
                            setVideosReloadNonce((prev) => prev + 1)
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Thử lại</span>
                        </button>
                      </div>
                    ) : videos.length === 0 ? (
                      <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-10 text-center space-y-3">
                        <Film
                          className="w-9 h-9 text-[#8a8a8a] mx-auto"
                          aria-hidden="true"
                        />
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-[#ececec]">
                            Video của {channel.name}
                          </h3>
                          <p className="text-xs text-[#8a8a8a]">
                            Chưa có video công khai nào được tải lên kênh này.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                        {videos.map((video) => (
                          <YtVideoCard
                            key={video.videoId}
                            video={toChannelVideoCardItem(video, channel)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: PLAYLISTS */}
                {activeTab === "PLAYLISTS" && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-[#ececec]">
                        Danh sách phát ({playlists.length})
                      </h2>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => setIsCreatePlaylistOpen(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          Tạo danh sách phát
                        </button>
                      )}
                    </div>

                    {playlistsLoading ? (
                      <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-10 flex flex-col items-center justify-center gap-3">
                        <Loader2 className="w-7 h-7 text-[#9bf73c] animate-spin" />
                        <p className="text-xs text-[#8a8a8a]">
                          Đang tải danh sách phát...
                        </p>
                      </div>
                    ) : playlistsError ? (
                      <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-8 text-center space-y-2">
                        <AlertCircle className="w-8 h-8 text-[#ff5c5c] mx-auto" />
                        <p className="text-xs text-[#8a8a8a]">
                          {playlistsError}
                        </p>
                      </div>
                    ) : playlists.length === 0 ? (
                      <div className="rounded-2xl bg-[#1c1c1c] border border-[#525252] p-10 text-center space-y-3">
                        <ListVideo
                          className="w-9 h-9 text-[#8a8a8a] mx-auto"
                          aria-hidden="true"
                        />
                        <div className="space-y-1">
                          <h3 className="text-sm font-bold text-[#ececec]">
                            Danh sách phát
                          </h3>
                          <p className="text-xs text-[#8a8a8a]">
                            {isOwner
                              ? "Bạn chưa tạo danh sách phát nào trên kênh này."
                              : "Kênh chưa tạo danh sách phát công khai nào."}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                        {playlists.map((pl) => (
                          <PlaylistCard
                            key={pl.playlistId}
                            playlist={pl}
                            isOwner={isOwner}
                            onEdit={(item) => setEditingPlaylist(item)}
                            onDelete={(item) => setDeletingPlaylist(item)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Tab: ABOUT */}
                {activeTab === "ABOUT" && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl text-xs">
                    <div className="md:col-span-2 space-y-4 p-5 rounded-2xl bg-[#2d2d2d] border border-[#525252]">
                      <div className="space-y-2">
                        <h3 className="font-bold text-sm text-[#ececec]">
                          Mô tả kênh
                        </h3>
                        <p className="text-[#d4d4d4] leading-relaxed whitespace-pre-line">
                          {channel.bio ||
                            "Kênh chưa cập nhật mô tả giới thiệu."}
                        </p>
                      </div>

                      {socialEntries.length > 0 && (
                        <div className="space-y-2 pt-3 border-t border-[#525252]">
                          <h4 className="font-bold text-sm text-[#ececec]">
                            Liên kết
                          </h4>
                          <div className="flex flex-wrap gap-2">
                            {socialEntries.map(([platform, url]) => (
                              <a
                                key={platform}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1c1c1c] border border-[#525252] text-[#ececec] hover:border-[#9bf73c] hover:text-[#9bf73c] transition-colors"
                              >
                                <Globe
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                                <span className="capitalize">{platform}</span>
                                <ExternalLink
                                  className="w-3 h-3"
                                  aria-hidden="true"
                                />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 p-5 rounded-2xl bg-[#2d2d2d] border border-[#525252] h-fit">
                      <h3 className="font-bold text-sm text-[#ececec]">
                        Thống kê
                      </h3>
                      <div className="space-y-2 text-[#d4d4d4]">
                        <div className="flex justify-between">
                          <span className="text-[#8a8a8a]">Người đăng ký</span>
                          <span className="font-mono text-[#ececec]">
                            {channel.stats.followersCount.toLocaleString(
                              "vi-VN",
                            )}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#8a8a8a]">Tổng số video</span>
                          <span className="font-mono text-[#ececec]">
                            {channel.stats.videosCount.toLocaleString("vi-VN")}
                          </span>
                        </div>
                        {typeof channel.stats.totalViews === "number" && (
                          <div className="flex justify-between">
                            <span className="text-[#8a8a8a]">
                              Tổng lượt xem
                            </span>
                            <span className="font-mono text-[#ececec]">
                              {channel.stats.totalViews.toLocaleString("vi-VN")}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <CreatePlaylistDialog
        isOpen={isCreatePlaylistOpen}
        onClose={() => setIsCreatePlaylistOpen(false)}
        onCreated={(created) => setPlaylists((prev) => [created, ...prev])}
      />

      <EditPlaylistDialog
        isOpen={Boolean(editingPlaylist)}
        playlist={editingPlaylist}
        onClose={() => setEditingPlaylist(null)}
        onUpdated={(updated) =>
          setPlaylists((prev) =>
            prev.map((p) =>
              p.playlistId === updated.playlistId ? updated : p,
            ),
          )
        }
      />

      <DeletePlaylistDialog
        isOpen={Boolean(deletingPlaylist)}
        playlist={deletingPlaylist}
        onClose={() => setDeletingPlaylist(null)}
        onDeleted={(playlistId) =>
          setPlaylists((prev) =>
            prev.filter((p) => p.playlistId !== playlistId),
          )
        }
      />
    </div>
  );
}

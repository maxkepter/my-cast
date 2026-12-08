"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Film,
  Flame,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import { YtVideoCard } from "@/components/youtube/yt-video-card";
import { RecentHistoryShelf } from "@/components/recommendation/recent-history-shelf";
import {
  extractRecommendationErrorMessage,
  recommendationService,
} from "@/services/recommendation.service";
import { HomeFeedMode, HomeRecommendationRes } from "@/types/recommendation";

function getFeedSectionMeta(feedMode: HomeFeedMode): {
  title: string;
  subtitle: string;
  isTrending: boolean;
} {
  switch (feedMode) {
    case "SUBSCRIPTIONS_ONLY":
      return {
        title: "Từ kênh bạn theo dõi",
        subtitle: "30 video mới nhất từ các kênh bạn đã đăng ký",
        isTrending: false,
      };
    case "SUBSCRIPTIONS_MIXED_TRENDING_7D":
      return {
        title: "Dành cho bạn & Thịnh hành 7 ngày",
        subtitle: "Kết hợp video mới từ kênh theo dõi và xu hướng 7 ngày qua",
        isTrending: false,
      };
    case "GUEST_TRENDING_7D":
    default:
      return {
        title: "Thịnh hành trong 7 ngày",
        subtitle: "Top 30 video có lượt xem cao nhất trong 7 ngày gần đây",
        isTrending: true,
      };
  }
}

export default function HomePage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [recommendationData, setRecommendationData] =
    useState<HomeRecommendationRes | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    let isMounted = true;

    const loadHomeRecommendations = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res =
          await recommendationService.getHomeRecommendations(isAuthenticated);
        if (!isMounted) return;
        setRecommendationData({
          isAuthenticated: Boolean(res?.isAuthenticated),
          feedMode: res?.feedMode ?? "GUEST_TRENDING_7D",
          feed: Array.isArray(res?.feed) ? res.feed.slice(0, 30) : [],
          recentHistory: Array.isArray(res?.recentHistory)
            ? res.recentHistory.slice(0, 10)
            : [],
        });
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(extractRecommendationErrorMessage(err));
        setRecommendationData(null);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadHomeRecommendations();
    return () => {
      isMounted = false;
    };
  }, [authLoading, isAuthenticated, reloadNonce]);

  const feedItems = useMemo(
    () => recommendationData?.feed ?? [],
    [recommendationData],
  );
  const recentHistory = useMemo(
    () =>
      isAuthenticated && recommendationData?.recentHistory
        ? recommendationData.recentHistory.slice(0, 10)
        : [],
    [isAuthenticated, recommendationData],
  );

  const filteredVideos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return feedItems;

    return feedItems.filter((item) => {
      const titleMatch = item.title.toLowerCase().includes(query);
      const channelNameMatch = (item.channel?.name ?? "")
        .toLowerCase()
        .includes(query);
      const channelHandleMatch = (item.channel?.handle ?? "")
        .toLowerCase()
        .includes(query);
      return titleMatch || channelNameMatch || channelHandleMatch;
    });
  }, [feedItems, searchQuery]);

  const feedMeta = getFeedSectionMeta(
    recommendationData?.feedMode ?? "GUEST_TRENDING_7D",
  );
  const isInitialLoading = authLoading || loading;

  return (
    <div className="min-h-screen flex flex-col bg-[#1c1c1c] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        onSearch={(q) => setSearchQuery(q)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
          <div className="p-4 sm:p-6 max-w-[2000px] mx-auto w-full">
            {isInitialLoading ? (
              <div className="space-y-6" aria-busy="true">
                <div className="flex items-center justify-between">
                  <div className="h-6 w-56 rounded-lg bg-[#2d2d2d] animate-pulse" />
                  <div className="h-4 w-32 rounded-lg bg-[#2d2d2d] animate-pulse" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                  {Array.from({ length: 12 }).map((_, idx) => (
                    <div key={idx} className="space-y-3 animate-pulse">
                      <div className="aspect-video w-full rounded-xl bg-[#2d2d2d] border border-[#525252]/40" />
                      <div className="flex gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#2d2d2d] shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-3.5 bg-[#2d2d2d] rounded w-11/12" />
                          <div className="h-3 bg-[#2d2d2d] rounded w-2/3" />
                          <div className="h-2.5 bg-[#2d2d2d] rounded w-1/2" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : errorMessage ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto my-10">
                <div className="w-14 h-14 mx-auto rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center">
                  <AlertCircle className="w-7 h-7 text-[#ff5c5c]" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-[#ececec]">
                    Không thể tải danh sách đề xuất
                  </h2>
                  <p className="text-sm text-[#8a8a8a]">{errorMessage}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Thử lại</span>
                </button>
              </div>
            ) : (
              <>
                {isAuthenticated && recentHistory.length > 0 && (
                  <RecentHistoryShelf items={recentHistory} />
                )}

                <section aria-label={feedMeta.title}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2d2d2d] border border-[#525252] text-[#9bf73c]">
                        {feedMeta.isTrending ? (
                          <Flame className="w-4 h-4" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <h1 className="text-base sm:text-lg font-bold text-[#ececec] tracking-tight">
                          {feedMeta.title}
                        </h1>
                        <p className="text-xs text-[#8a8a8a]">
                          {feedMeta.subtitle}
                        </p>
                      </div>
                    </div>

                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-full bg-[#2d2d2d] hover:bg-[#3d3d3d] border border-[#525252] text-xs font-medium text-[#ececec] transition-colors cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5 text-[#9bf73c]" />
                        <span>Lọc: &quot;{searchQuery.trim()}&quot;</span>
                        <X className="w-3.5 h-3.5 text-[#8a8a8a]" />
                      </button>
                    )}
                  </div>

                  {filteredVideos.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                      {filteredVideos.map((video) => (
                        <YtVideoCard key={video.videoId} video={video} />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] text-center py-16 px-6 space-y-3">
                      <div className="w-14 h-14 mx-auto rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center text-[#8a8a8a]">
                        {searchQuery.trim() ? (
                          <Search className="w-6 h-6" />
                        ) : (
                          <Film className="w-6 h-6" />
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-[#ececec]">
                        {searchQuery.trim()
                          ? "Không tìm thấy video phù hợp"
                          : "Chưa có video đề xuất"}
                      </h3>
                      <p className="text-xs text-[#8a8a8a]">
                        {searchQuery.trim()
                          ? "Hãy thử từ khóa khác hoặc xóa bộ lọc tìm kiếm hiện tại."
                          : "Hãy khám phá thêm hoặc tải lại trang để cập nhật đề xuất mới."}
                      </p>
                      {searchQuery.trim() ? (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Xóa bộ lọc</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setReloadNonce((n) => n + 1)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Tải lại</span>
                        </button>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

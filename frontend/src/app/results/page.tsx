"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
} from "lucide-react";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import { SearchFilterBar } from "@/components/search/search-filter-bar";
import { SearchChannelCard } from "@/components/search/search-channel-card";
import { SearchVideoCard } from "@/components/search/search-video-card";
import { SearchPlaylistCard } from "@/components/search/search-playlist-card";
import { searchService } from "@/services/search.service";
import {
  SearchResponse,
  SearchResultType,
  SearchSortBy,
} from "@/types/search";

const PAGE_SIZE = 20;

const VALID_TYPES: SearchResultType[] = ["ALL", "VIDEO", "PLAYLIST", "CHANNEL"];
const VALID_SORTS: SearchSortBy[] = ["RELEVANCE", "VIEWS", "NEWEST"];

function parseResultType(raw: string | null): SearchResultType {
  if (raw && VALID_TYPES.includes(raw as SearchResultType)) {
    return raw as SearchResultType;
  }
  return "ALL";
}

function parseSortBy(raw: string | null): SearchSortBy {
  if (raw && VALID_SORTS.includes(raw as SearchSortBy)) {
    return raw as SearchSortBy;
  }
  return "RELEVANCE";
}

function parsePage(raw: string | null): number {
  const n = Number.parseInt(raw || "1", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function ResultsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải kết quả">
      <div className="flex items-center gap-2">
        {[96, 80, 128, 76].map((width, idx) => (
          <div
            key={idx}
            style={{ width }}
            className="h-9 rounded-full bg-[#2d2d2d] animate-pulse"
          />
        ))}
      </div>
      <div className="space-y-4">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="flex flex-col gap-3 rounded-xl p-2 sm:flex-row sm:gap-4 animate-pulse"
          >
            <div className="aspect-video w-full shrink-0 rounded-xl bg-[#2d2d2d] sm:w-80" />
            <div className="flex-1 space-y-2.5 py-1">
              <div className="h-4 w-3/4 rounded bg-[#2d2d2d]" />
              <div className="h-3 w-1/3 rounded bg-[#2d2d2d]" />
              <div className="flex items-center gap-2 pt-1">
                <div className="h-6 w-6 rounded-full bg-[#2d2d2d]" />
                <div className="h-3 w-28 rounded bg-[#2d2d2d]" />
              </div>
              <div className="h-3 w-5/6 rounded bg-[#2d2d2d]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SearchResultsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const query = (searchParams.get("search_query") ?? "").trim();
  const activeType = parseResultType(searchParams.get("type"));
  const sortBy = parseSortBy(searchParams.get("sort"));
  const page = parsePage(searchParams.get("page"));

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const updateSearchUrl = useCallback(
    (next: {
      q?: string;
      type?: SearchResultType;
      sort?: SearchSortBy;
      page?: number;
    }) => {
      const params = new URLSearchParams();
      const nextQuery = (next.q ?? query).trim();
      const nextType = next.type ?? activeType;
      const nextSort = next.sort ?? sortBy;
      const nextPage = next.page ?? page;

      if (nextQuery) params.set("search_query", nextQuery);
      if (nextType !== "ALL") params.set("type", nextType);
      if (nextSort !== "RELEVANCE") params.set("sort", nextSort);
      if (nextPage > 1) params.set("page", String(nextPage));

      const qs = params.toString();
      router.push(qs ? `/results?${qs}` : "/results");
    },
    [activeType, page, query, router, sortBy],
  );

  useEffect(() => {
    if (!query) {
      return;
    }

    const controller = new AbortController();

    const fetchResults = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await searchService.search(
          {
            q: query,
            type: activeType,
            sort: sortBy,
            page,
            size: PAGE_SIZE,
          },
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setData(res);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Không thể kết nối máy chủ tìm kiếm.";
        setErrorMessage(msg);
        setData(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void fetchResults();
    return () => {
      controller.abort();
    };
  }, [activeType, page, query, reloadNonce, sortBy]);

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / Math.max(1, data.size || PAGE_SIZE)))
    : 1;
  const hasFiltersApplied = activeType !== "ALL" || sortBy !== "RELEVANCE";

  return (
    <div className="min-h-screen flex flex-col bg-[#1c1c1c] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        initialQuery={query}
        onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
        onSearch={(nextQ) =>
          updateSearchUrl({
            q: nextQ,
            type: activeType,
            sort: sortBy,
            page: 1,
          })
        }
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto w-full max-w-5xl space-y-6">
            {!query ? (
              <div className="my-12 rounded-2xl border border-[#3d3d3d] bg-[#2d2d2d]/60 p-10 text-center space-y-3">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#525252] bg-[#141414] text-[#9bf73c]">
                  <Search className="h-6 w-6" />
                </div>
                <h1 className="text-lg font-semibold text-[#ececec]">
                  Tìm kiếm trên MyCast
                </h1>
                <p className="text-xs text-[#8a8a8a]">
                  Nhập tên video, danh sách phát hoặc kênh vào thanh tìm kiếm
                  phía trên để bắt đầu.
                </p>
              </div>
            ) : (
              <>
                <SearchFilterBar
                  activeType={activeType}
                  sortBy={sortBy}
                  counts={data?.counts}
                  onTypeChange={(nextType) =>
                    updateSearchUrl({ type: nextType, page: 1 })
                  }
                  onSortChange={(nextSort) =>
                    updateSearchUrl({ sort: nextSort, page: 1 })
                  }
                />

                {loading ? (
                  <ResultsSkeleton />
                ) : errorMessage ? (
                  <div className="rounded-2xl border border-[#ff5c5c]/40 bg-[#2d2d2d] p-8 text-center space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#ff5c5c]/40 bg-[#1c1c1c] text-[#ff5c5c]">
                      <AlertCircle className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold text-[#ececec]">
                        Lỗi tải kết quả tìm kiếm
                      </h2>
                      <p className="text-xs text-[#8a8a8a]">{errorMessage}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReloadNonce((n) => n + 1)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#9bf73c] px-5 py-2 text-xs font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Thử lại</span>
                    </button>
                  </div>
                ) : !data || data.items.length === 0 ? (
                  <div className="rounded-2xl border border-[#3d3d3d] bg-[#2d2d2d]/60 p-10 text-center space-y-4">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#525252] bg-[#141414] text-[#8a8a8a]">
                      <Search className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold text-[#ececec]">
                        Không tìm thấy kết quả cho &ldquo;{query}&rdquo;
                      </h2>
                      <p className="text-xs text-[#8a8a8a]">
                        Thử từ khóa ngắn hơn hoặc chuyển sang tab &ldquo;Tất
                        cả&rdquo; để mở rộng phạm vi.
                      </p>
                    </div>
                    {hasFiltersApplied && (
                      <button
                        type="button"
                        onClick={() =>
                          updateSearchUrl({
                            type: "ALL",
                            sort: "RELEVANCE",
                            page: 1,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#9bf73c] px-4 py-2 text-xs font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] cursor-pointer"
                      >
                        Xóa bộ lọc
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="space-y-3">
                      {data.items.map((item, idx) => {
                        if (item.itemType === "CHANNEL" && item.channel) {
                          return (
                            <SearchChannelCard
                              key={`channel-${item.channel.channelId}-${idx}`}
                              channel={item.channel}
                            />
                          );
                        }
                        if (item.itemType === "VIDEO" && item.video) {
                          return (
                            <SearchVideoCard
                              key={`video-${item.video.videoId}-${idx}`}
                              video={item.video}
                            />
                          );
                        }
                        if (item.itemType === "PLAYLIST" && item.playlist) {
                          return (
                            <SearchPlaylistCard
                              key={`playlist-${item.playlist.playlistId}-${idx}`}
                              playlist={item.playlist}
                            />
                          );
                        }
                        return null;
                      })}
                    </div>

                    {totalPages > 1 && (
                      <nav
                        aria-label="Phân trang kết quả tìm kiếm"
                        className="flex items-center justify-center gap-4 border-t border-[#3d3d3d] pt-6"
                      >
                        <button
                          type="button"
                          disabled={page <= 1}
                          onClick={() => updateSearchUrl({ page: page - 1 })}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#3d3d3d] bg-[#2d2d2d] px-4 py-2 text-xs font-medium text-[#ececec] transition-colors hover:bg-[#3d3d3d] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          <span>Trang trước</span>
                        </button>

                        <span className="text-xs font-medium text-[#8a8a8a]">
                          Trang {page} / {totalPages}
                        </span>

                        <button
                          type="button"
                          disabled={!data.hasMore && page >= totalPages}
                          onClick={() => updateSearchUrl({ page: page + 1 })}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#3d3d3d] bg-[#2d2d2d] px-4 py-2 text-xs font-medium text-[#ececec] transition-colors hover:bg-[#3d3d3d] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <span>Trang sau</span>
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </nav>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function SearchResultsPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#1c1c1c] p-6 text-[#ececec]">
          <div className="mx-auto max-w-5xl">
            <ResultsSkeleton />
          </div>
        </div>
      }
    >
      <SearchResultsContent />
    </Suspense>
  );
}

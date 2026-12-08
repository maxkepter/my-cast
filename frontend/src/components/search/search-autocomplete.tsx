"use client";

import React from "react";
import {
  ArrowUpRight,
  Clock,
  Film,
  ListVideo,
  Loader2,
  Search,
  Tv,
  X,
} from "lucide-react";
import { SearchSuggestionItem, SearchSuggestionType } from "@/types/search";

export const RECENT_SEARCHES_KEY = "mycast_recent_searches";
export const MAX_RECENT_SEARCHES = 8;

export function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed || typeof window === "undefined") {
    return getRecentSearches();
  }
  const existing = getRecentSearches().filter(
    (item) => item.toLowerCase() !== trimmed.toLowerCase(),
  );
  const next = [trimmed, ...existing].slice(0, MAX_RECENT_SEARCHES);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function removeRecentSearch(query: string): string[] {
  const next = getRecentSearches().filter(
    (item) => item.toLowerCase() !== query.trim().toLowerCase(),
  );
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

const SUGGESTION_TYPE_LABELS: Record<SearchSuggestionType, string> = {
  CHANNEL: "Kênh",
  VIDEO: "Video",
  PLAYLIST: "Danh sách phát",
};

export interface SearchAutocompleteProps {
  query: string;
  isOpen: boolean;
  recentSearches: string[];
  suggestions: SearchSuggestionItem[];
  isLoading?: boolean;
  activeIndex: number;
  onSelectRecent: (query: string) => void;
  onRemoveRecent: (query: string) => void;
  onSelectSuggestion: (suggestion: SearchSuggestionItem) => void;
}

export function SearchAutocomplete({
  query,
  isOpen,
  recentSearches,
  suggestions,
  isLoading = false,
  activeIndex,
  onSelectRecent,
  onRemoveRecent,
  onSelectSuggestion,
}: SearchAutocompleteProps) {
  if (!isOpen) return null;

  const trimmedQuery = query.trim();
  const isRecentMode = trimmedQuery.length === 0;

  if (isRecentMode && recentSearches.length === 0) {
    return null;
  }

  return (
    <div
      role="listbox"
      aria-label={isRecentMode ? "Lịch sử tìm kiếm gần đây" : "Gợi ý tìm kiếm"}
      className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-[#3d3d3d] bg-[#2d2d2d] shadow-2xl"
    >
      {isRecentMode ? (
        <div className="py-2">
          <div className="px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8a8a8a]">
            Lịch sử tìm kiếm gần đây
          </div>
          <ul>
            {recentSearches.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <li
                  key={item}
                  role="option"
                  aria-selected={isActive}
                  className={`flex items-center justify-between gap-2 px-4 py-2 transition-colors ${
                    isActive
                      ? "border-l-2 border-[#9bf73c] bg-[#3d3d3d]"
                      : "hover:bg-[#3d3d3d]"
                  }`}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectRecent(item);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <Clock className="h-4 w-4 shrink-0 text-[#8a8a8a]" />
                    <span className="truncate text-sm text-[#ececec]">
                      {item}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa "${item}" khỏi lịch sử`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onRemoveRecent(item);
                    }}
                    className="rounded-full p-1 text-[#8a8a8a] transition-colors hover:bg-[#525252] hover:text-[#ececec]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="py-2">
          {isLoading ? (
            <div className="flex items-center gap-2.5 px-4 py-3 text-sm text-[#8a8a8a]">
              <Loader2 className="h-4 w-4 animate-spin text-[#9bf73c]" />
              <span>Đang tìm gợi ý...</span>
            </div>
          ) : suggestions.length === 0 ? (
            <div className="flex items-center gap-2.5 px-4 py-3 text-sm text-[#8a8a8a]">
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate">
                Nhấn Enter để tìm &ldquo;{trimmedQuery}&rdquo;
              </span>
            </div>
          ) : (
            <ul>
              {suggestions.map((item, idx) => {
                const isActive = idx === activeIndex;
                const isChannel = item.type === "CHANNEL";
                const isPlaylist = item.type === "PLAYLIST";

                return (
                  <li
                    key={`${item.type}-${item.entityId}-${idx}`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectSuggestion(item);
                      }}
                      className={`flex w-full items-center gap-3 px-4 py-2 text-left transition-colors ${
                        isActive
                          ? "border-l-2 border-[#9bf73c] bg-[#3d3d3d]"
                          : "hover:bg-[#3d3d3d]"
                      }`}
                    >
                      {isChannel ? (
                        item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.text}
                            className="h-8 w-8 shrink-0 rounded-full border border-[#3d3d3d] object-cover bg-[#141414]"
                          />
                        ) : (
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#3d3d3d] bg-[#141414] text-[#8a8a8a]">
                            <Tv className="h-4 w-4" />
                          </div>
                        )
                      ) : item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.text}
                          className="h-[27px] w-12 shrink-0 rounded object-cover bg-[#141414]"
                        />
                      ) : (
                        <div className="flex h-[27px] w-12 shrink-0 items-center justify-center rounded bg-[#141414] text-[#8a8a8a]">
                          {isPlaylist ? (
                            <ListVideo className="h-4 w-4" />
                          ) : (
                            <Film className="h-4 w-4" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#ececec]">
                          {item.text}
                        </p>
                        {item.subtitle && (
                          <p className="truncate text-xs text-[#8a8a8a]">
                            {item.subtitle}
                          </p>
                        )}
                      </div>

                      <span
                        className={`shrink-0 rounded-full border border-[#525252] bg-[#141414] px-2 py-0.5 text-[11px] font-medium ${
                          isChannel ? "text-[#9bf73c]" : "text-[#8a8a8a]"
                        }`}
                      >
                        {SUGGESTION_TYPE_LABELS[item.type]}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#8a8a8a]" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import React from "react";
import { SlidersHorizontal } from "lucide-react";
import { SearchCounts, SearchResultType, SearchSortBy } from "@/types/search";

export interface SearchFilterBarProps {
  activeType: SearchResultType;
  sortBy: SearchSortBy;
  counts?: SearchCounts;
  onTypeChange: (type: SearchResultType) => void;
  onSortChange: (sort: SearchSortBy) => void;
}

const FILTER_OPTIONS: Array<{
  type: SearchResultType;
  label: string;
  countKey: keyof SearchCounts;
}> = [
  { type: "ALL", label: "Tất cả", countKey: "all" },
  { type: "VIDEO", label: "Video", countKey: "videos" },
  { type: "PLAYLIST", label: "Danh sách phát", countKey: "playlists" },
  { type: "CHANNEL", label: "Kênh", countKey: "channels" },
];

const SORT_OPTIONS: Array<{ value: SearchSortBy; label: string }> = [
  { value: "RELEVANCE", label: "Liên quan nhất" },
  { value: "VIEWS", label: "Phổ biến nhất" },
  { value: "NEWEST", label: "Mới nhất" },
];

export function SearchFilterBar({
  activeType,
  sortBy,
  counts,
  onTypeChange,
  onSortChange,
}: SearchFilterBarProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-[#3d3d3d] pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div
        role="tablist"
        aria-label="Lọc kết quả tìm kiếm"
        className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0"
      >
        {FILTER_OPTIONS.map((option) => {
          const isActive = activeType === option.type;
          const count = counts?.[option.countKey];
          return (
            <button
              key={option.type}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTypeChange(option.type)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs transition-colors sm:text-sm ${
                isActive
                  ? "bg-[#9bf73c] font-semibold text-[#1c1c1c] hover:bg-[#7ad81f]"
                  : "border border-[#3d3d3d] bg-[#2d2d2d] font-medium text-[#ececec] hover:bg-[#3d3d3d]"
              }`}
            >
              {option.label}
              {typeof count === "number" ? ` (${count})` : ""}
            </button>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <SlidersHorizontal className="h-4 w-4 text-[#8a8a8a]" />
        <label htmlFor="search-sort-select" className="sr-only">
          Sắp xếp kết quả
        </label>
        <select
          id="search-sort-select"
          value={sortBy}
          onChange={(e) => onSortChange(e.target.value as SearchSortBy)}
          className="rounded-full border border-[#3d3d3d] bg-[#2d2d2d] px-3.5 py-1.5 text-xs font-medium text-[#ececec] outline-none transition-colors hover:bg-[#3d3d3d] focus:border-[#9bf73c] sm:text-sm"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              Sắp xếp: {option.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

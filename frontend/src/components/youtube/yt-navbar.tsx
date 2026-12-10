"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Library,
  LogOut,
  Menu,
  Mic,
  Play,
  Plus,
  Search,
  Settings,
  User,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { ChannelAvatar } from "@/components/ui/channel-avatar";
import {
  SearchAutocomplete,
  getRecentSearches,
  removeRecentSearch,
  saveRecentSearch,
} from "@/components/search/search-autocomplete";
import { searchService } from "@/services/search.service";
import { SearchSuggestionItem } from "@/types/search";

interface YtNavbarProps {
  onToggleSidebar?: () => void;
  onSearch?: (query: string) => void;
  initialQuery?: string;
}

export function YtNavbar({
  onToggleSidebar,
  onSearch,
  initialQuery = "",
}: YtNavbarProps) {
  const router = useRouter();
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const { user, isAuthenticated, isLoading, logout } = useAuth();

  if (initialQuery !== prevInitialQuery) {
    setPrevInitialQuery(initialQuery);
    setSearchQuery(initialQuery);
  }

  // Đóng dropdown menu người dùng & dropdown tìm kiếm khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setIsSearchOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounce fetch gợi ý tìm kiếm khi người dùng gõ từ khóa
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();

    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true);
      try {
        const res = await searchService.getSuggestions(
          trimmed,
          8,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          setSuggestions(res.suggestions ?? []);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSuggestionsLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const executeSearch = useCallback(
    (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return;
      setRecentSearches(saveRecentSearch(trimmed));
      setSearchQuery(trimmed);
      setIsSearchOpen(false);
      setActiveIndex(-1);
      if (onSearch) {
        onSearch(trimmed);
      } else {
        router.push(`/results?search_query=${encodeURIComponent(trimmed)}`);
      }
    },
    [onSearch, router],
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(searchQuery);
  };

  const handleSelectSuggestion = (item: SearchSuggestionItem) => {
    setRecentSearches(saveRecentSearch(item.text));
    setSearchQuery(item.text);
    setIsSearchOpen(false);
    setActiveIndex(-1);
    router.push(item.targetHref);
  };

  const handleRemoveRecent = (queryToRemove: string) => {
    setRecentSearches(removeRecentSearch(queryToRemove));
    setActiveIndex(-1);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const isRecentMode = searchQuery.trim().length === 0;
    const itemCount = isRecentMode ? recentSearches.length : suggestions.length;

    if (e.key === "Escape") {
      setIsSearchOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (!isSearchOpen || itemCount === 0) {
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % itemCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? itemCount - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      if (isRecentMode) {
        const selected = recentSearches[activeIndex];
        if (selected) executeSearch(selected);
      } else {
        const selected = suggestions[activeIndex];
        if (selected) handleSelectSuggestion(selected);
      }
    }
  };

  const displayName =
    user?.profile?.displayName || user?.username || "Người dùng";

  return (
    <header className="sticky top-0 z-50 h-14 w-full bg-[#1c1c1c] border-b border-[#2d2d2d] px-4 flex items-center justify-between gap-4 select-none">
      {/* KHỐI TRÁI: Menu Hamburger & Logo */}
      <div className="flex items-center gap-4 shrink-0">
        <button
          onClick={onToggleSidebar}
          className="p-2 rounded-full hover:bg-[#2d2d2d] text-[#ececec] transition-colors focus:outline-none"
          title="Mở rộng / Thu gọn menu"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <Link href="/" className="flex items-center gap-2 group">
          <div className="flex h-8 w-9 items-center justify-center rounded-xl bg-[#9bf73c] text-[#141414] shadow-sm shadow-[#9bf73c]/30 group-hover:scale-105 transition-transform">
            <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
          </div>
          <div className="flex items-baseline">
            <span className="text-lg font-black tracking-tight text-[#ececec]">
              MyCast
            </span>
            <span className="text-[10px] font-bold text-[#8a8a8a] ml-1 tracking-wider uppercase">
              VN
            </span>
          </div>
        </Link>
      </div>

      {/* KHỐI GIỮA: Thanh tìm kiếm chuẩn phong cách YouTube */}
      <div className="flex-1 max-w-2xl mx-auto flex items-center justify-center gap-2">
        <div ref={searchContainerRef} className="relative flex-1 max-w-xl">
          <form onSubmit={handleSearchSubmit} className="flex items-center">
            <div className="relative flex-1 flex items-center">
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  setRecentSearches(getRecentSearches());
                  setIsSearchOpen(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!val.trim()) {
                    setSuggestions([]);
                    setSuggestionsLoading(false);
                  }
                  setIsSearchOpen(true);
                  setActiveIndex(-1);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Tìm kiếm video, podcast, livestream..."
                role="combobox"
                aria-label="Tìm kiếm"
                aria-controls="yt-search-autocomplete"
                aria-expanded={isSearchOpen}
                aria-autocomplete="list"
                className="w-full h-10 pl-4 pr-10 rounded-l-full bg-[#141414] border border-[#3d3d3d] focus:border-[#9bf73c] text-sm text-[#ececec] placeholder-[#8a8a8a] focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSearchQuery("");
                    setSuggestions([]);
                    setActiveIndex(-1);
                    setRecentSearches(getRecentSearches());
                    setIsSearchOpen(true);
                  }}
                  className="absolute right-3 text-[#8a8a8a] hover:text-[#ececec]"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="h-10 px-5 rounded-r-full bg-[#2d2d2d] border border-l-0 border-[#3d3d3d] hover:bg-[#3d3d3d] text-[#d4d4d4] hover:text-[#ececec] flex items-center justify-center transition-colors"
              title="Tìm kiếm"
              aria-label="Tìm kiếm"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>

          <SearchAutocomplete
            query={searchQuery}
            isOpen={isSearchOpen}
            recentSearches={recentSearches}
            suggestions={suggestions}
            isLoading={suggestionsLoading}
            activeIndex={activeIndex}
            onSelectRecent={(q) => executeSearch(q)}
            onRemoveRecent={handleRemoveRecent}
            onSelectSuggestion={handleSelectSuggestion}
          />
        </div>

        {/* Nút tìm kiếm bằng giọng nói */}
        <button
          type="button"
          className="h-10 w-10 rounded-full bg-[#2d2d2d] hover:bg-[#3d3d3d] text-[#ececec] hidden sm:flex items-center justify-center transition-colors shrink-0"
          title="Tìm kiếm bằng giọng nói"
        >
          <Mic className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* KHỐI PHẢI: Actions & Trạng thái Đăng nhập / User Profile */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Nút Tạo / Tải lên */}
        <Link
          href="/upload"
          className="hidden md:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#2d2d2d] hover:bg-[#3d3d3d] text-[#ececec] text-xs font-semibold border border-[#3d3d3d] hover:border-[#525252] transition-colors"
        >
          <Plus className="w-4 h-4 text-[#9bf73c]" aria-hidden="true" />
          <span>Tạo</span>
        </Link>

        {/* Trạng thái xác thực */}
        {isLoading ? (
          <div className="h-9 w-9 rounded-full bg-[#2d2d2d] border border-[#3d3d3d] animate-pulse" />
        ) : isAuthenticated && user ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 rounded-full p-0.5 hover:ring-2 hover:ring-[#9bf73c]/50 transition-all focus:outline-none"
              title={displayName}
            >
              <ChannelAvatar
                src={user.profile?.avatar}
                name={displayName}
                size="sm"
                imageClassName="border-[#9bf73c]/40"
                fallbackClassName="border-[#9bf73c]/50"
              />
            </button>

            {/* Dropdown Menu tài khoản */}
            {userMenuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-[#525252] bg-[#2d2d2d] p-2 shadow-2xl shadow-black/80 z-50 text-left">
                {/* Header User Info */}
                <div className="flex items-center gap-3 p-3 border-b border-[#3d3d3d]">
                  <ChannelAvatar
                    src={user.profile?.avatar}
                    name={displayName}
                    size="lg"
                    imageClassName="border-[#9bf73c]"
                    fallbackClassName="border-[#9bf73c]"
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-sm text-[#ececec] truncate">
                      {displayName}
                    </span>
                    <span className="text-xs text-[#8a8a8a] truncate">
                      {user.email || `@${user.username}`}
                    </span>
                    {user.role === "ADMIN" && (
                      <span className="mt-1 inline-flex items-center w-fit rounded-full bg-[#9bf73c]/10 px-2 py-0.5 text-[10px] font-bold text-[#9bf73c] border border-[#9bf73c]/30">
                        ADMIN
                      </span>
                    )}
                  </div>
                </div>

                {/* Danh sách hành động */}
                <div className="py-1 text-xs">
                  <Link
                    href={`/channel/${user.username || "me"}`}
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#ececec] hover:bg-[#3d3d3d] transition-colors"
                  >
                    <User className="w-4 h-4 text-[#8a8a8a]" aria-hidden="true" />
                    <span>Kênh của bạn</span>
                  </Link>

                  <Link
                    href="/library"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#ececec] hover:bg-[#3d3d3d] transition-colors"
                  >
                    <Library className="w-4 h-4 text-[#8a8a8a]" aria-hidden="true" />
                    <span>Thư viện cá nhân</span>
                  </Link>

                  {user.role === "ADMIN" && (
                    <Link
                      href="/admin/storage-nodes"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#9bf73c] hover:bg-[#3d3d3d] transition-colors font-medium"
                    >
                      <Settings className="w-4 h-4 text-[#9bf73c]" aria-hidden="true" />
                      <span>Trang Quản trị Staff Portal</span>
                    </Link>
                  )}
                </div>

                <div className="pt-1 mt-1 border-t border-[#3d3d3d]">
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      logout();
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[#ff5c5c] hover:bg-[#ff5c5c]/10 transition-colors text-xs font-semibold"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Nút Đăng nhập */
          <Link
            href="/login"
            className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-[#9bf73c]/50 text-[#9bf73c] hover:bg-[#9bf73c]/10 text-xs font-semibold transition-colors"
          >
            <User className="w-4 h-4" aria-hidden="true" />
            <span>Đăng nhập</span>
          </Link>
        )}
      </div>
    </header>
  );
}

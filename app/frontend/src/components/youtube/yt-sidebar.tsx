"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronRight,
  History,
  Home,
  ListVideo,
  MessageSquare,
  RotateCcw,
  ThumbsUp,
  Tv,
  User,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { ChannelAvatar } from "@/components/ui/channel-avatar";
import { channelService } from "@/services/channel.service";
import { SubscribedChannelRes } from "@/types/channel";

interface YtSidebarProps {
  collapsed?: boolean;
}

export function YtSidebar({ collapsed = false }: YtSidebarProps) {
  const pathname = usePathname();
  const { isAuthenticated } = useAuth();
  const [subscriptions, setSubscriptions] = useState<SubscribedChannelRes[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [subsError, setSubsError] = useState(false);

  const loadSubscriptions = useCallback(async () => {
    if (!isAuthenticated) {
      setSubscriptions([]);
      setSubsError(false);
      return;
    }
    setSubsLoading(true);
    setSubsError(false);
    try {
      const data = await channelService.getSubscriptions();
      setSubscriptions(Array.isArray(data) ? data : []);
    } catch {
      setSubsError(true);
    } finally {
      setSubsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadSubscriptions();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadSubscriptions]);

  if (collapsed) {
    return (
      <aside className="w-18 shrink-0 bg-[#141414] border-r border-[#3d3d3d] hidden md:flex flex-col items-center py-3 gap-5 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto select-none">
        <Link
          href="/"
          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl text-[10px] w-14 transition-colors ${
            pathname === "/"
              ? "text-[#9bf73c] bg-[#2d2d2d] font-bold"
              : "text-[#8a8a8a] hover:text-[#ececec] hover:bg-[#2d2d2d]"
          }`}
          title="Trang chủ"
        >
          <Home className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Trang chủ</span>
        </Link>

        <Link
          href="/subscriptions"
          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl text-[10px] w-14 transition-colors ${
            pathname === "/subscriptions"
              ? "text-[#9bf73c] bg-[#2d2d2d] font-bold"
              : "text-[#8a8a8a] hover:text-[#ececec] hover:bg-[#2d2d2d]"
          }`}
          title="Kênh đăng ký"
        >
          <Tv className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Đăng ký</span>
        </Link>

        <Link
          href={isAuthenticated ? "/library" : "/login"}
          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl text-[10px] w-14 transition-colors ${
            pathname === "/library"
              ? "text-[#9bf73c] bg-[#2d2d2d] font-bold"
              : "text-[#8a8a8a] hover:text-[#ececec] hover:bg-[#2d2d2d]"
          }`}
          title="Bạn / Thư viện"
        >
          <User className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Bạn</span>
        </Link>

        <Link
          href="/playlists"
          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl text-[10px] w-14 transition-colors ${
            pathname?.startsWith("/playlists")
              ? "text-[#9bf73c] bg-[#2d2d2d] font-bold"
              : "text-[#8a8a8a] hover:text-[#ececec] hover:bg-[#2d2d2d]"
          }`}
          title="Danh sách phát"
        >
          <ListVideo className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Playlist</span>
        </Link>

        <Link
          href={isAuthenticated ? "/liked" : "/login"}
          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl text-[10px] w-14 transition-colors ${
            pathname === "/liked"
              ? "text-[#9bf73c] bg-[#2d2d2d] font-bold"
              : "text-[#8a8a8a] hover:text-[#ececec] hover:bg-[#2d2d2d]"
          }`}
          title="Video đã thích"
        >
          <ThumbsUp className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Đã thích</span>
        </Link>
      </aside>
    );
  }

  return (
    <aside className="w-60 shrink-0 bg-[#141414] border-r border-[#3d3d3d] hidden lg:flex flex-col px-3 py-3 gap-4 sticky top-14 h-[calc(100vh-3.5rem)] overflow-y-auto select-none">
      {/* SECTION 1: Điều hướng chính */}
      <div className="space-y-1 text-xs">
        <Link
          href="/"
          className={`flex items-center gap-4 px-3 py-2.5 rounded-xl font-semibold transition-colors ${
            pathname === "/"
              ? "bg-[#2d2d2d] text-[#9bf73c]"
              : "text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec]"
          }`}
        >
          <Home className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Trang chủ</span>
        </Link>

        <Link
          href="/subscriptions"
          className={`flex items-center gap-4 px-3 py-2.5 rounded-xl font-semibold transition-colors ${
            pathname === "/subscriptions"
              ? "bg-[#2d2d2d] text-[#9bf73c]"
              : "text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec]"
          }`}
        >
          <Tv className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Kênh đăng ký</span>
        </Link>
      </div>

      <hr className="border-[#3d3d3d]" />

      {/* SECTION CHO NGƯỜI CHƯA ĐĂNG NHẬP: Lời nhắc đăng nhập */}
      {!isAuthenticated && (
        <>
          <div className="px-2 py-1 space-y-3">
            <p className="text-xs text-[#d4d4d4] leading-relaxed">
              Đăng nhập để thích video, bình luận và theo dõi kênh yêu thích.
            </p>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-[#9bf73c]/50 text-[#9bf73c] hover:bg-[#9bf73c]/10 text-xs font-semibold transition-colors"
            >
              <User className="w-4 h-4" aria-hidden="true" />
              <span>Đăng nhập</span>
            </Link>
          </div>
          <hr className="border-[#3d3d3d]" />
        </>
      )}

      {/* SECTION 2: Bạn / Người dùng */}
      <div className="space-y-1 text-xs">
        <Link
          href={isAuthenticated ? "/library" : "/login"}
          className="flex items-center justify-between px-3 py-1 font-bold text-[#ececec] hover:text-[#9bf73c] transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <span>Bạn</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </Link>

        <Link
          href={isAuthenticated ? "/channel/me" : "/login"}
          className={`flex items-center gap-4 px-3 py-2 rounded-xl transition-colors ${
            pathname?.startsWith("/channel")
              ? "bg-[#2d2d2d] text-[#9bf73c]"
              : "text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec]"
          }`}
        >
          <User className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Kênh của bạn</span>
        </Link>

        <Link
          href="/history"
          className={`flex items-center gap-4 px-3 py-2 rounded-xl transition-colors ${
            pathname === "/history"
              ? "bg-[#2d2d2d] text-[#9bf73c]"
              : "text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec]"
          }`}
        >
          <History className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Lịch sử xem</span>
        </Link>

        <Link
          href="/playlists"
          className={`flex items-center gap-4 px-3 py-2 rounded-xl transition-colors ${
            pathname === "/playlists"
              ? "bg-[#2d2d2d] text-[#9bf73c]"
              : "text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec]"
          }`}
        >
          <ListVideo className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Danh sách phát</span>
        </Link>

        <Link
          href={isAuthenticated ? "/liked" : "/login"}
          className={`flex items-center gap-4 px-3 py-2 rounded-xl transition-colors ${
            pathname === "/liked"
              ? "bg-[#2d2d2d] text-[#9bf73c]"
              : "text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec]"
          }`}
        >
          <ThumbsUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Video đã thích</span>
        </Link>

        <Link
          href="/library#discussions"
          className="flex items-center gap-4 px-3 py-2 rounded-xl text-[#d4d4d4] hover:bg-[#2d2d2d] hover:text-[#ececec] transition-colors"
        >
          <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Thảo luận của bạn</span>
        </Link>
      </div>

      <hr className="border-[#3d3d3d]" />

      {/* SECTION 3: Kênh đã đăng ký */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#8a8a8a]">
            Kênh Đăng Ký
          </span>
          {isAuthenticated && subscriptions.length > 0 && (
            <Link
              href="/subscriptions"
              className="text-[11px] font-medium text-[#8a8a8a] hover:text-[#9bf73c] transition-colors"
            >
              Xem tất cả
            </Link>
          )}
        </div>

        <div className="space-y-0.5 text-xs">
          {!isAuthenticated ? (
            <p className="px-3 py-1.5 text-[11px] text-[#8a8a8a]">
              Đăng nhập để xem kênh đã đăng ký.
            </p>
          ) : subsLoading ? (
            <div
              className="space-y-1.5 px-3 py-1"
              aria-label="Đang tải kênh đăng ký"
            >
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="flex items-center gap-3 py-1">
                  <div className="w-6 h-6 rounded-full bg-[#2d2d2d] animate-pulse shrink-0" />
                  <div className="h-3 flex-1 rounded bg-[#2d2d2d] animate-pulse" />
                </div>
              ))}
            </div>
          ) : subsError ? (
            <div className="px-3 py-1.5 space-y-1.5">
              <p className="text-[11px] text-[#8a8a8a]">
                Không tải được kênh đăng ký.
              </p>
              <button
                type="button"
                onClick={() => void loadSubscriptions()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9bf73c] hover:underline"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Thử lại
              </button>
            </div>
          ) : subscriptions.length === 0 ? (
            <p className="px-3 py-1.5 text-[11px] text-[#8a8a8a]">
              Bạn chưa đăng ký kênh nào.
            </p>
          ) : (
            subscriptions.slice(0, 8).map((sub) => (
              <Link
                key={sub.channelId}
                href={`/channel/${encodeURIComponent(sub.handle)}`}
                className="flex items-center gap-3 px-3 py-1.5 rounded-xl hover:bg-[#2d2d2d] transition-colors group"
              >
                <ChannelAvatar src={sub.avatarUrl} name={sub.name} size="xs" />
                <span className="truncate text-[#d4d4d4] group-hover:text-[#ececec]">
                  {sub.name}
                </span>
              </Link>
            ))
          )}
        </div>
      </div>

      <hr className="border-[#3d3d3d]" />

      {/* Footer Info */}
      <div className="px-3 text-[10px] text-[#8a8a8a] leading-relaxed mt-auto">
        MyCast 2026 • Thảo luận mở & Video
        <br />
        OpenDesign System
      </div>
    </aside>
  );
}

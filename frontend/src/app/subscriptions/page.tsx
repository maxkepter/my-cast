"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Film,
  Loader2,
  LogIn,
  RefreshCw,
  Tv,
  Users,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { YtNavbar } from "@/components/youtube/yt-navbar";
import { YtSidebar } from "@/components/youtube/yt-sidebar";
import {
  channelService,
  getChannelErrorMessage,
} from "@/services/channel.service";
import { SubscribedChannelRes } from "@/types/channel";

function getChannelInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function SubscriptionsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [subscriptions, setSubscriptions] = useState<SubscribedChannelRes[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadSubscriptions = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const list = await channelService.getSubscriptions();
      setSubscriptions(list);
    } catch (error: unknown) {
      setErrorMessage(getChannelErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || !isAuthenticated) {
      return;
    }

    let isMounted = true;

    const fetchInitial = async () => {
      try {
        const list = await channelService.getSubscriptions();
        if (!isMounted) return;
        setSubscriptions(list);
        setErrorMessage(null);
      } catch (error: unknown) {
        if (!isMounted) return;
        setErrorMessage(getChannelErrorMessage(error));
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void fetchInitial();
    return () => {
      isMounted = false;
    };
  }, [authLoading, isAuthenticated]);

  const showLoading = authLoading || (isAuthenticated && isLoading);

  return (
    <div className="min-h-screen flex flex-col bg-[#141414] text-[#ececec] selection:bg-[#9bf73c] selection:text-[#1c1c1c]">
      <YtNavbar
        onToggleSidebar={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <div className="flex-1 flex overflow-hidden">
        <YtSidebar collapsed={sidebarCollapsed} />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-7xl mx-auto space-y-8">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-[#ececec]">
                  Kênh Đã Đăng Ký
                </h1>
                <p className="text-xs text-[#8a8a8a] mt-1">
                  Theo dõi các nhà sáng tạo nội dung bạn đã đăng ký trên MyCast.
                </p>
              </div>
              {isAuthenticated && !isLoading && (
                <button
                  type="button"
                  onClick={() => void loadSubscriptions()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#2d2d2d] hover:bg-[#3d3d3d] border border-[#525252] text-xs font-semibold text-[#ececec] transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Làm mới</span>
                </button>
              )}
            </div>

            {showLoading ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-12 flex flex-col items-center justify-center gap-3 text-center">
                <Loader2
                  className="w-7 h-7 text-[#9bf73c] animate-spin"
                  aria-hidden="true"
                />
                <p className="text-sm text-[#d4d4d4]">
                  Đang tải danh sách kênh đã đăng ký...
                </p>
              </div>
            ) : !isAuthenticated ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-10 max-w-lg mx-auto text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center">
                  <Tv className="w-6 h-6 text-[#9bf73c]" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-[#ececec]">
                    Đăng nhập để xem kênh đã đăng ký
                  </h2>
                  <p className="text-xs text-[#8a8a8a]">
                    Các kênh bạn theo dõi sẽ hiển thị tại đây sau khi đăng nhập.
                  </p>
                </div>
                <Link
                  href="/login?redirect=/subscriptions"
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] active:bg-[#5aa616] text-[#1c1c1c] font-bold text-sm transition-colors"
                >
                  <LogIn
                    className="w-4 h-4 text-[#1c1c1c]"
                    aria-hidden="true"
                  />
                  <span>Đăng nhập ngay</span>
                </Link>
              </div>
            ) : errorMessage ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-8 max-w-lg mx-auto text-center space-y-4">
                <AlertCircle
                  className="w-8 h-8 text-[#ff5c5c] mx-auto"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#ececec]">
                    Không thể tải danh sách đăng ký
                  </h2>
                  <p className="text-xs text-[#8a8a8a]">{errorMessage}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadSubscriptions()}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] font-bold text-xs transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-10 max-w-lg mx-auto text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center">
                  <Users
                    className="w-6 h-6 text-[#8a8a8a]"
                    aria-hidden="true"
                  />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-[#ececec]">
                    Bạn chưa đăng ký kênh nào
                  </h2>
                  <p className="text-xs text-[#8a8a8a]">
                    Khám phá các nhà sáng tạo trên MyCast và nhấn Đăng ký để
                    theo dõi họ tại đây.
                  </p>
                </div>
                <Link
                  href="/"
                  className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] font-bold text-sm transition-colors"
                >
                  Khám phá kênh
                </Link>
              </div>
            ) : (
              <>
                {/* Carousel Kênh Đăng Ký */}
                <div className="flex items-center gap-4 overflow-x-auto pb-2 scrollbar-none">
                  {subscriptions.map((sub) => (
                    <Link
                      key={sub.channelId}
                      href={`/channel/${encodeURIComponent(sub.handle)}`}
                      className="flex flex-col items-center gap-1.5 cursor-pointer shrink-0 group"
                    >
                      <div className="w-14 h-14 rounded-full bg-[#1c1c1c] border-2 border-[#9bf73c] p-0.5 group-hover:scale-105 transition-transform">
                        {sub.avatarUrl ? (
                          <img
                            src={sub.avatarUrl}
                            alt={sub.name}
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-[#2d2d2d] flex items-center justify-center font-bold text-xs text-[#9bf73c]">
                            {getChannelInitials(sub.name)}
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-[#ececec] max-w-[80px] truncate text-center group-hover:text-[#9bf73c]">
                        {sub.name}
                      </span>
                    </Link>
                  ))}
                </div>

                {/* Danh sách chi tiết kênh đã đăng ký */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {subscriptions.map((sub) => (
                    <Link
                      key={sub.channelId}
                      href={`/channel/${encodeURIComponent(sub.handle)}`}
                      className="rounded-2xl bg-[#2d2d2d] border border-[#525252] p-4 flex items-center gap-4 hover:border-[#9bf73c]/60 transition-colors group"
                    >
                      <div className="w-14 h-14 rounded-full bg-[#1c1c1c] border border-[#525252] overflow-hidden shrink-0 flex items-center justify-center">
                        {sub.avatarUrl ? (
                          <img
                            src={sub.avatarUrl}
                            alt={sub.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-sm font-bold text-[#9bf73c]">
                            {getChannelInitials(sub.name)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <h2 className="text-sm font-bold text-[#ececec] truncate group-hover:text-[#9bf73c] transition-colors">
                          {sub.name}
                        </h2>
                        <p className="text-xs font-mono text-[#8a8a8a] truncate">
                          {sub.handle}
                        </p>
                        <div className="flex items-center gap-3 text-[11px] text-[#d4d4d4]">
                          <span className="inline-flex items-center gap-1">
                            <Users
                              className="w-3.5 h-3.5 text-[#9bf73c]"
                              aria-hidden="true"
                            />
                            {sub.followersCount.toLocaleString("vi-VN")}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Film
                              className="w-3.5 h-3.5 text-[#8a8a8a]"
                              aria-hidden="true"
                            />
                            {sub.totalVideos.toLocaleString("vi-VN")} video
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

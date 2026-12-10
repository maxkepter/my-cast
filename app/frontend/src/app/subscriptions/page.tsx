"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Film, RefreshCw, Tv, Users } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { AppShell } from "@/components/layout/app-shell";
import { ChannelAvatar } from "@/components/ui/channel-avatar";
import {
  AuthRequiredCard,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/ui/state-cards";
import {
  channelService,
  getChannelErrorMessage,
} from "@/services/channel.service";
import { SubscribedChannelRes } from "@/types/channel";

export default function SubscriptionsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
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
    <AppShell
      canvasVariant="deep"
      mainClassName="flex-1 overflow-y-auto p-4 sm:p-6"
    >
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
          <LoadingState message="Đang tải danh sách kênh đã đăng ký..." />
        ) : !isAuthenticated ? (
          <AuthRequiredCard
            icon={<Tv className="w-6 h-6" aria-hidden="true" />}
            title="Đăng nhập để xem kênh đã đăng ký"
            description="Các kênh bạn theo dõi sẽ hiển thị tại đây sau khi đăng nhập."
            loginHref="/login?redirect=/subscriptions"
          />
        ) : errorMessage ? (
          <ErrorState
            title="Không thể tải danh sách đăng ký"
            message={errorMessage}
            onRetry={() => void loadSubscriptions()}
          />
        ) : subscriptions.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" aria-hidden="true" />}
            title="Bạn chưa đăng ký kênh nào"
            description="Khám phá các nhà sáng tạo trên MyCast và nhấn Đăng ký để theo dõi họ tại đây."
            actionLabel="Khám phá kênh"
            actionHref="/"
          />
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
                  <ChannelAvatar
                    src={sub.avatarUrl}
                    name={sub.name}
                    size="xl"
                    className="border-2 border-[#9bf73c] group-hover:scale-105 transition-transform"
                  />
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
                  <ChannelAvatar
                    src={sub.avatarUrl}
                    name={sub.name}
                    size="xl"
                    fallbackClassName="bg-[#1c1c1c]"
                  />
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
    </AppShell>
  );
}

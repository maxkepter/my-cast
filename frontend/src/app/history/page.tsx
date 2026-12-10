"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Clock,
  ListVideo,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState, ErrorState } from "@/components/ui/state-cards";
import { extractVideoErrorMessage, videoService } from "@/services/video.service";
import { WatchVideoItem } from "@/types/history";
import { WatchHistoryItem } from "@/components/history/watch-history-item";

export default function WatchHistoryPage() {
  const [historyItems, setHistoryItems] = useState<WatchVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [showConfirmClear, setShowConfirmClear] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const loadHistory = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const res = await videoService.getWatchHistory(1, 30);
        if (!isMounted) return;
        setHistoryItems(Array.isArray(res.data) ? res.data : []);
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(
          extractVideoErrorMessage(err, "Không thể tải lịch sử xem video."),
        );
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadHistory();

    return () => {
      isMounted = false;
    };
  }, [reloadNonce]);

  const handleRemoveItem = async (videoId: string) => {
    setErrorMessage(null);
    try {
      await videoService.removeFromWatchHistory(videoId);
      setHistoryItems((prev) =>
        prev.filter((item) => item.videoId !== videoId),
      );
    } catch (err: unknown) {
      setErrorMessage(
        extractVideoErrorMessage(
          err,
          "Không thể xóa video khỏi lịch sử xem.",
        ),
      );
    }
  };

  const handleClearAll = async () => {
    setClearing(true);
    setErrorMessage(null);
    try {
      await videoService.clearWatchHistory();
      setHistoryItems([]);
      setShowConfirmClear(false);
    } catch (err: unknown) {
      setErrorMessage(
        extractVideoErrorMessage(
          err,
          "Không thể xóa toàn bộ lịch sử xem.",
        ),
      );
      setShowConfirmClear(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#1c1c1c] text-[#ececec] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-[#3d3d3d]">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#9bf73c] mb-1">
              <Clock className="w-4 h-4" aria-hidden="true" />
              Nhật ký phát lại
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ececec]">
              Lịch sử xem video
            </h1>
            <p className="text-xs text-[#8a8a8a] mt-1">
              Theo dõi và tiếp tục thưởng thức các nội dung bạn đã từng xem
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/playlists"
              className="px-4 py-2 text-xs font-semibold text-[#d4d4d4] bg-[#2d2d2d] border border-[#525252] rounded-xl hover:bg-[#3d3d3d] hover:text-[#ececec] transition-all flex items-center gap-2"
            >
              <ListVideo className="w-4 h-4 text-[#9bf73c]" aria-hidden="true" />
              Danh sách phát
            </Link>

            {historyItems.length > 0 && (
              <button
                type="button"
                onClick={() => setShowConfirmClear(true)}
                className="px-4 py-2 text-xs font-semibold text-[#ff5c5c] bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl hover:bg-[#ff5c5c]/20 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Xóa toàn bộ lịch sử
              </button>
            )}
          </div>
        </div>

        {/* Inline Error Banner when list already has items */}
        {errorMessage && historyItems.length > 0 && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#ff5c5c]/40 bg-[#2d2d2d] px-4 py-3"
          >
            <div className="flex items-center gap-2.5 text-xs text-[#ececec]">
              <AlertCircle className="w-4 h-4 text-[#ff5c5c] shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c] text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Thử lại</span>
            </button>
          </div>
        )}

        {/* History List */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 bg-[#2d2d2d] border border-[#3d3d3d] rounded-2xl animate-pulse"
              />
            ))}
          </div>
        ) : errorMessage && historyItems.length === 0 ? (
          <ErrorState
            title="Không thể tải lịch sử xem"
            message={errorMessage}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : historyItems.length === 0 ? (
          <EmptyState
            icon={<Clock className="w-8 h-8 text-[#9bf73c]" aria-hidden="true" />}
            title="Chưa có lịch sử xem"
            description="Các video bạn xem sẽ được lưu lại tại đây kèm tiến độ để bạn có thể xem tiếp bất cứ lúc nào."
            actionLabel="Khám phá video ngay"
            actionHref="/playlists"
          />
        ) : (
          <div className="space-y-3">
            {historyItems.map((item) => (
              <WatchHistoryItem
                key={item.videoId}
                item={item}
                onRemove={handleRemoveItem}
              />
            ))}
          </div>
        )}
      </div>

      {/* Confirm Clear All Dialog */}
      <ConfirmDialog
        isOpen={showConfirmClear}
        onClose={() => setShowConfirmClear(false)}
        onConfirm={handleClearAll}
        title="Xóa toàn bộ lịch sử xem?"
        description="Toàn bộ nhật ký và tiến độ xem video của bạn trên MyCast sẽ bị xóa vĩnh viễn khỏi tài khoản."
        confirmLabel="Xác nhận xóa tất cả"
        loadingLabel="Đang xóa..."
        tone="danger"
        isConfirming={clearing}
      />
    </div>
  );
}

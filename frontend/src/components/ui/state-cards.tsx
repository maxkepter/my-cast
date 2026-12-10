"use client";

import React, { ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, Film, Loader2, LogIn, RefreshCw } from "lucide-react";

export interface LoadingStateProps {
  message?: string;
  variant?: "card" | "inline";
  className?: string;
}

export function LoadingState({
  message = "Đang tải dữ liệu...",
  variant = "card",
  className = "",
}: LoadingStateProps) {
  if (variant === "inline") {
    return (
      <div
        aria-busy="true"
        className={`flex items-center justify-center gap-2.5 py-6 text-xs text-[#8a8a8a] ${className}`}
      >
        <Loader2
          className="w-4 h-4 text-[#9bf73c] animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
        {message && <span>{message}</span>}
      </div>
    );
  }

  return (
    <div
      aria-busy="true"
      className={`rounded-2xl bg-[#2d2d2d] border border-[#525252] p-10 sm:p-12 flex flex-col items-center justify-center gap-3 text-center ${className}`}
    >
      <Loader2
        className="w-7 h-7 text-[#9bf73c] animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      {message && <p className="text-sm text-[#d4d4d4]">{message}</p>}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
  className?: string;
}

export function ErrorState({
  title = "Đã xảy ra lỗi",
  message,
  onRetry,
  retryLabel = "Thử lại",
  compact = false,
  className = "",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`rounded-2xl bg-[#2d2d2d] border border-[#525252] text-center space-y-4 ${
        compact ? "p-5" : "p-8 sm:p-10 max-w-lg mx-auto"
      } ${className}`}
    >
      <div
        className={`mx-auto rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center ${
          compact ? "w-10 h-10" : "w-14 h-14"
        }`}
      >
        <AlertCircle
          className={
            compact ? "w-5 h-5 text-[#ff5c5c]" : "w-7 h-7 text-[#ff5c5c]"
          }
          aria-hidden="true"
        />
      </div>

      <div className="space-y-1.5">
        {title && (
          <h2
            className={`font-bold text-[#ececec] ${
              compact ? "text-sm" : "text-base sm:text-lg"
            }`}
          >
            {title}
          </h2>
        )}
        <p className="text-xs text-[#8a8a8a] leading-relaxed">{message}</p>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] active:bg-[#5aa616] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  actionLabel,
  actionHref,
  onAction,
  compact = false,
  className = "",
}: EmptyStateProps) {
  const renderedAction =
    action ??
    (actionLabel && actionHref ? (
      <Link
        href={actionHref}
        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] active:bg-[#5aa616] text-[#1c1c1c] text-xs font-bold transition-colors"
      >
        {actionLabel}
      </Link>
    ) : actionLabel && onAction ? (
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] active:bg-[#5aa616] text-[#1c1c1c] text-xs font-bold transition-colors cursor-pointer"
      >
        {actionLabel}
      </button>
    ) : null);

  return (
    <div
      className={`rounded-2xl bg-[#2d2d2d] border border-[#3d3d3d] text-center space-y-4 ${
        compact ? "p-6" : "py-14 px-6 max-w-lg mx-auto"
      } ${className}`}
    >
      <div
        className={`mx-auto rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center text-[#8a8a8a] ${
          compact ? "w-10 h-10" : "w-14 h-14"
        }`}
      >
        {icon ?? <Film className="w-6 h-6" aria-hidden="true" />}
      </div>

      <div className="space-y-1.5">
        <h3 className="text-base font-bold text-[#ececec]">{title}</h3>
        {description && (
          <p className="text-xs text-[#8a8a8a] leading-relaxed">{description}</p>
        )}
      </div>

      {renderedAction && <div className="pt-1">{renderedAction}</div>}
    </div>
  );
}

export interface AuthRequiredCardProps {
  title: string;
  description: string;
  loginHref?: string;
  ctaLabel?: string;
  icon?: ReactNode;
  className?: string;
}

export function AuthRequiredCard({
  title,
  description,
  loginHref = "/login",
  ctaLabel = "Đăng nhập ngay",
  icon,
  className = "",
}: AuthRequiredCardProps) {
  return (
    <div
      className={`rounded-2xl bg-[#2d2d2d] border border-[#525252] p-10 max-w-lg mx-auto text-center space-y-4 ${className}`}
    >
      <div className="w-14 h-14 mx-auto rounded-full bg-[#1c1c1c] border border-[#525252] flex items-center justify-center text-[#9bf73c]">
        {icon ?? <LogIn className="w-6 h-6" aria-hidden="true" />}
      </div>

      <div className="space-y-1.5">
        <h2 className="text-lg font-bold text-[#ececec]">{title}</h2>
        <p className="text-xs text-[#8a8a8a] leading-relaxed">{description}</p>
      </div>

      <Link
        href={loginHref}
        className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full bg-[#9bf73c] hover:bg-[#7ad81f] active:bg-[#5aa616] text-[#1c1c1c] font-bold text-xs transition-colors"
      >
        <LogIn className="w-4 h-4 text-[#1c1c1c]" aria-hidden="true" />
        <span>{ctaLabel}</span>
      </Link>
    </div>
  );
}

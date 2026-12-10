"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, Loader2, UserPlus } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import {
  channelService,
  getChannelErrorMessage,
} from "@/services/channel.service";
import { FollowStatusRes } from "@/types/channel";

export interface SubscribeButtonProps {
  channelId: string;
  ownerId?: string;
  initialFollowing?: boolean;
  initialFollowersCount?: number;
  onFollowChange?: (status: FollowStatusRes) => void;
  className?: string;
  size?: "sm" | "md" | "lg";
  showCount?: boolean;
}

const SIZE_CLASSES: Record<
  NonNullable<SubscribeButtonProps["size"]>,
  string
> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-2.5 text-sm",
};

/**
 * Reusable channel subscribe/unsubscribe button aligned with MyCast DESIGN.md.
 */
export function SubscribeButton({
  channelId,
  ownerId,
  initialFollowing = false,
  initialFollowersCount = 0,
  onFollowChange,
  className = "",
  size = "md",
  showCount = false,
}: SubscribeButtonProps) {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [prevInitialFollowing, setPrevInitialFollowing] =
    useState(initialFollowing);
  const [prevInitialCount, setPrevInitialCount] = useState(
    initialFollowersCount,
  );
  const [isFollowing, setIsFollowing] = useState(initialFollowing);
  const [followersCount, setFollowersCount] = useState(initialFollowersCount);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (prevInitialFollowing !== initialFollowing) {
    setPrevInitialFollowing(initialFollowing);
    setIsFollowing(initialFollowing);
  }

  if (prevInitialCount !== initialFollowersCount) {
    setPrevInitialCount(initialFollowersCount);
    setFollowersCount(initialFollowersCount);
  }

  if (ownerId && user?.userId === ownerId) {
    return null;
  }

  const handleToggleFollow = async () => {
    if (isSubmitting) return;

    if (!isAuthenticated) {
      router.push("/login");
      return;
    }

    const previousFollowing = isFollowing;
    const previousCount = followersCount;
    const nextFollowing = !previousFollowing;
    const optimisticCount = Math.max(
      0,
      previousCount + (nextFollowing ? 1 : -1),
    );

    setIsSubmitting(true);
    setErrorMessage(null);
    setIsFollowing(nextFollowing);
    setFollowersCount(optimisticCount);

    try {
      const status = nextFollowing
        ? await channelService.followChannel(channelId)
        : await channelService.unfollowChannel(channelId);

      setIsFollowing(status.isFollowing);
      setFollowersCount(status.followersCount);
      onFollowChange?.(status);
    } catch (error: unknown) {
      setIsFollowing(previousFollowing);
      setFollowersCount(previousCount);
      setErrorMessage(getChannelErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const baseClasses =
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#9bf73c]/60 disabled:cursor-not-allowed disabled:opacity-60";

  const stateClasses = isFollowing
    ? "border border-[#525252] bg-[#2d2d2d] text-[#ececec] hover:bg-[#3d3d3d]"
    : "bg-[#9bf73c] text-[#1c1c1c] hover:bg-[#7ad81f] active:bg-[#5aa616]";

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void handleToggleFollow()}
        disabled={isSubmitting}
        aria-pressed={isFollowing}
        className={`${baseClasses} ${SIZE_CLASSES[size]} ${stateClasses} ${className}`.trim()}
      >
        {isSubmitting ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : isFollowing ? (
          <BellRing className="h-4 w-4" aria-hidden="true" />
        ) : (
          <UserPlus className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{isFollowing ? "Đã đăng ký" : "Đăng ký"}</span>
        {showCount && (
          <span className="text-xs opacity-80">
            ({followersCount.toLocaleString("vi-VN")})
          </span>
        )}
      </button>

      {errorMessage && (
        <p role="alert" className="text-xs text-[#ff5c5c]">
          {errorMessage}
        </p>
      )}
    </div>
  );
}

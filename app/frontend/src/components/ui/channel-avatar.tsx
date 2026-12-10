"use client";

import React, { useState } from "react";
import { getChannelInitials } from "@/lib/channel-utils";

export type ChannelAvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface ChannelAvatarProps {
  src?: string | null;
  name: string;
  size?: ChannelAvatarSize;
  className?: string;
  imageClassName?: string;
  fallbackClassName?: string;
}

const SIZE_CLASSES: Record<ChannelAvatarSize, string> = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-9 h-9 text-xs",
  lg: "w-10 h-10 text-sm",
  xl: "w-14 h-14 text-sm",
};

export function ChannelAvatar({
  src,
  name,
  size = "md",
  className = "",
  imageClassName = "",
  fallbackClassName = "",
}: ChannelAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmedSrc = src?.trim() || "";
  const canShowImage = Boolean(trimmedSrc) && failedSrc !== trimmedSrc;
  const sizeClass = SIZE_CLASSES[size];

  if (canShowImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={trimmedSrc}
        alt={name}
        onError={() => setFailedSrc(trimmedSrc)}
        className={`${sizeClass} rounded-full object-cover border border-[#525252] bg-[#2d2d2d] shrink-0 ${imageClassName} ${className}`.trim()}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeClass} rounded-full bg-[#2d2d2d] border border-[#525252] flex items-center justify-center font-bold text-[#9bf73c] shrink-0 ${fallbackClassName} ${className}`.trim()}
    >
      {getChannelInitials(name)}
    </div>
  );
}

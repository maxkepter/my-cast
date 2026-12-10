"use client";

import React, { ReactNode, useState } from "react";
import { Film } from "lucide-react";

export interface MediaImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallback?: ReactNode;
  fallbackClassName?: string;
  loading?: "eager" | "lazy";
}

export function MediaImage({
  src,
  alt,
  className = "w-full h-full object-cover",
  fallback,
  fallbackClassName = "w-full h-full flex items-center justify-center bg-[#2d2d2d] text-[#8a8a8a]",
  loading = "lazy",
}: MediaImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const trimmedSrc = src?.trim() || "";
  const canShowImage = Boolean(trimmedSrc) && failedSrc !== trimmedSrc;

  if (canShowImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={trimmedSrc}
        alt={alt}
        loading={loading}
        onError={() => setFailedSrc(trimmedSrc)}
        className={className}
      />
    );
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  return (
    <div className={fallbackClassName}>
      <Film className="w-6 h-6" aria-hidden="true" />
    </div>
  );
}

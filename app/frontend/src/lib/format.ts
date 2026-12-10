export function formatDurationSeconds(
  seconds?: number | null,
  fallback = "",
): string {
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds) ||
    seconds <= 0
  ) {
    return fallback;
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatViewCount(views: number): string {
  const safeViews = Number.isFinite(views) && views >= 0 ? views : 0;
  if (safeViews >= 1_000_000) {
    const val = (safeViews / 1_000_000).toFixed(1).replace(/\.0$/, "");
    return `${val} Tr lượt xem`;
  }
  if (safeViews >= 1_000) {
    const val = (safeViews / 1_000).toFixed(1).replace(/\.0$/, "");
    return `${val}K lượt xem`;
  }
  return `${safeViews.toLocaleString("vi-VN")} lượt xem`;
}

export function formatCompactCount(
  count: number,
  style: "vi" | "en" = "vi",
): string {
  const safe = Number.isFinite(count) && count >= 0 ? count : 0;
  if (style === "en") {
    if (safe >= 1_000_000) {
      return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    }
    if (safe >= 1_000) {
      return `${(safe / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
    }
    return safe.toString();
  }

  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, "")} Tr`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return safe.toLocaleString("vi-VN");
}

export function formatRelativeTimeVi(isoDate?: string | null): string {
  if (!isoDate) return "";
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return "";

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return "Vừa xong";

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ngày trước`;

  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks} tuần trước`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} tháng trước`;

  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears} năm trước`;
}

export function formatShortDateTimeVi(isoDate?: string | null): string {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return date.toLocaleDateString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes <= 0 || Number.isNaN(bytes)) return "0 B";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(k)),
    sizes.length - 1,
  );
  if (i <= 0) return `${bytes} B`;
  const val = bytes / Math.pow(k, i);
  return `${parseFloat(val.toFixed(dm))} ${sizes[i]}`;
}

export function stripFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot <= 0) {
    return fileName;
  }
  return fileName.slice(0, lastDot);
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatBytes,
  formatCompactCount,
  formatDurationSeconds,
  formatRelativeTimeVi,
  formatShortDateTimeVi,
  formatViewCount,
  stripFileExtension,
} from "./format";

describe("format utilities", () => {
  describe("formatDurationSeconds", () => {
    it("returns fallback for invalid, nullish, or non-positive values", () => {
      expect(formatDurationSeconds(undefined)).toBe("");
      expect(formatDurationSeconds(null)).toBe("");
      expect(formatDurationSeconds(0)).toBe("");
      expect(formatDurationSeconds(-5, "0:00")).toBe("0:00");
      expect(formatDurationSeconds(NaN, "--:--")).toBe("--:--");
    });

    it("formats mm:ss and h:mm:ss durations", () => {
      expect(formatDurationSeconds(5)).toBe("0:05");
      expect(formatDurationSeconds(125.9)).toBe("2:05");
      expect(formatDurationSeconds(3661)).toBe("1:01:01");
    });
  });

  describe("formatViewCount", () => {
    it("formats views with Vietnamese suffixes and guards invalid numbers", () => {
      expect(formatViewCount(-10)).toBe("0 lượt xem");
      expect(formatViewCount(NaN)).toBe("0 lượt xem");
      expect(formatViewCount(999)).toBe("999 lượt xem");
      expect(formatViewCount(1500)).toBe("1.5K lượt xem");
      expect(formatViewCount(2000)).toBe("2K lượt xem");
      expect(formatViewCount(1_200_000)).toBe("1.2 Tr lượt xem");
    });
  });

  describe("formatCompactCount", () => {
    it("formats vi and en compact counts", () => {
      expect(formatCompactCount(42, "vi")).toBe("42");
      expect(formatCompactCount(1500, "vi")).toBe("1.5K");
      expect(formatCompactCount(2_000_000, "vi")).toBe("2 Tr");
      expect(formatCompactCount(1500, "en")).toBe("1.5k");
      expect(formatCompactCount(1_200_000, "en")).toBe("1.2M");
      expect(formatCompactCount(-5, "en")).toBe("0");
    });
  });

  describe("formatRelativeTimeVi", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("handles empty/invalid dates and relative thresholds", () => {
      expect(formatRelativeTimeVi(null)).toBe("");
      expect(formatRelativeTimeVi("not-a-date")).toBe("");
      expect(formatRelativeTimeVi("2026-12-09T11:59:30.000Z")).toBe("Vừa xong");
      expect(formatRelativeTimeVi("2026-12-09T11:45:00.000Z")).toBe(
        "15 phút trước",
      );
      expect(formatRelativeTimeVi("2026-12-09T09:00:00.000Z")).toBe(
        "3 giờ trước",
      );
      expect(formatRelativeTimeVi("2026-12-07T12:00:00.000Z")).toBe(
        "2 ngày trước",
      );
      expect(formatRelativeTimeVi("2026-11-25T12:00:00.000Z")).toBe(
        "2 tuần trước",
      );
      expect(formatRelativeTimeVi("2026-09-01T12:00:00.000Z")).toBe(
        "3 tháng trước",
      );
      expect(formatRelativeTimeVi("2024-12-01T12:00:00.000Z")).toBe(
        "2 năm trước",
      );
    });
  });

  describe("formatShortDateTimeVi", () => {
    it("handles empty, invalid, and valid ISO dates", () => {
      expect(formatShortDateTimeVi(null)).toBe("");
      expect(formatShortDateTimeVi("")).toBe("");
      expect(formatShortDateTimeVi("invalid-date")).toBe("invalid-date");
      const formatted = formatShortDateTimeVi("2026-12-09T10:30:00.000Z");
      expect(formatted).toContain("2026");
    });
  });

  describe("formatBytes", () => {
    it("formats bytes accurately across units", () => {
      expect(formatBytes(0)).toBe("0 B");
      expect(formatBytes(-1)).toBe("0 B");
      expect(formatBytes(NaN)).toBe("0 B");
      expect(formatBytes(512)).toBe("512 B");
      expect(formatBytes(1024)).toBe("1 KB");
      expect(formatBytes(12_000_000_000, 1)).toBe("11.2 GB");
    });
  });

  describe("stripFileExtension", () => {
    it("strips only the trailing extension while preserving dotfiles", () => {
      expect(stripFileExtension("video.mp4")).toBe("video");
      expect(stripFileExtension("my.demo.video.mkv")).toBe("my.demo.video");
      expect(stripFileExtension("noext")).toBe("noext");
      expect(stripFileExtension(".env")).toBe(".env");
    });
  });
});

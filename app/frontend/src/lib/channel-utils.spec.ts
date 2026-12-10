import { beforeEach, describe, expect, it, vi } from "vitest";
import { channelService } from "@/services/channel.service";
import { ChannelDetailRes } from "@/types/channel";
import { WatchVideoRes } from "@/types/video";
import {
  getChannelHref,
  getChannelInitials,
  normalizeChannelIdentifier,
  resolveWatchChannel,
} from "./channel-utils";

vi.mock("@/services/channel.service", () => ({
  channelService: {
    getChannel: vi.fn(),
  },
}));

describe("channel-utils", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("getChannelInitials", () => {
    it("computes initials for empty, single-word, and multi-word names", () => {
      expect(getChannelInitials("")).toBe("MC");
      expect(getChannelInitials("   ")).toBe("MC");
      expect(getChannelInitials("MyCast")).toBe("MY");
      expect(getChannelInitials("Tech Architecture Lab")).toBe("TL");
    });
  });

  describe("normalizeChannelIdentifier", () => {
    it("keeps @handles, UUIDs, and ch- IDs unchanged and prefixes bare handles", () => {
      expect(normalizeChannelIdentifier("%40mycast")).toBe("@mycast");
      expect(normalizeChannelIdentifier("@mycast")).toBe("@mycast");
      expect(normalizeChannelIdentifier("mycast")).toBe("@mycast");
      expect(
        normalizeChannelIdentifier("550e8400-e29b-41d4-a716-446655440000"),
      ).toBe("550e8400-e29b-41d4-a716-446655440000");
      expect(normalizeChannelIdentifier("ch-1001")).toBe("ch-1001");
      expect(normalizeChannelIdentifier("  ")).toBe("");
    });
  });

  describe("getChannelHref", () => {
    it("prefers handle, falls back to ownerId or authorId", () => {
      expect(getChannelHref({ handle: "@mycast", ownerId: "u-1" })).toBe(
        "/channel/%40mycast",
      );
      expect(getChannelHref({ handle: "", ownerId: "u-1" })).toBe(
        "/channel/u-1",
      );
      expect(getChannelHref(null, "u-2")).toBe("/channel/u-2");
      expect(getChannelHref(null)).toBe("/channel");
    });
  });

  describe("resolveWatchChannel", () => {
    const baseWatched: WatchVideoRes = {
      videoId: "vid-1",
      authorId: "u-1",
      title: "Demo",
      videoFile: "https://cdn.example.com/v.m3u8",
      views: 10,
      likesCount: 1,
      sharesCount: 0,
    };

    it("maps embedded watched.channel without calling channelService", async () => {
      const result = await resolveWatchChannel({
        ...baseWatched,
        channel: {
          channelId: "ch-1",
          ownerId: "u-1",
          name: "MyCast",
          handle: "@mycast",
          avatarUrl: "https://cdn.example.com/a.jpg",
          followersCount: 500,
          isFollowedByViewer: true,
        },
      });

      expect(channelService.getChannel).not.toHaveBeenCalled();
      expect(result).toEqual({
        channelId: "ch-1",
        ownerId: "u-1",
        name: "MyCast",
        handle: "@mycast",
        bio: "",
        avatarUrl: "https://cdn.example.com/a.jpg",
        bannerUrl: "",
        stats: { followersCount: 500, videosCount: 0 },
        isFollowedByViewer: true,
      });
    });

    it("fetches channel by authorId when embedded channel is absent", async () => {
      const detail: ChannelDetailRes = {
        channelId: "ch-2",
        ownerId: "u-1",
        name: "Fallback Channel",
        handle: "@fallback",
        bio: "Bio",
        avatarUrl: "",
        bannerUrl: "",
        stats: { followersCount: 10, videosCount: 2 },
      };
      vi.mocked(channelService.getChannel).mockResolvedValueOnce(detail);

      const result = await resolveWatchChannel(baseWatched);

      expect(channelService.getChannel).toHaveBeenCalledWith("u-1");
      expect(result).toEqual(detail);
    });

    it("returns null gracefully when channelService.getChannel rejects", async () => {
      vi.mocked(channelService.getChannel).mockRejectedValueOnce(
        new Error("Not found"),
      );

      await expect(resolveWatchChannel(baseWatched)).resolves.toBeNull();
    });
  });
});

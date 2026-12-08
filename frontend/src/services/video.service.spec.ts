import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import {
  PaginatedAuthorVideosRes,
  videoService,
} from "./video.service";
import {
  ShareVideoRes,
  VideoLikeRes,
  VideoRes,
  WatchVideoRes,
} from "@/types/video";
import { PlaylistRes } from "@/types/playlist";
import { WatchHistoryRes } from "@/types/history";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/lib/token", () => ({
  tokenService: {
    getAccessToken: vi.fn(() => null),
  },
}));

describe("VideoService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("helpers", () => {
    it("resolves relative and absolute media URLs", () => {
      expect(videoService.resolveMediaUrl("")).toBe("");
      expect(videoService.resolveMediaUrl("https://cdn.example.com/v.mp4")).toBe(
        "https://cdn.example.com/v.mp4",
      );
      expect(videoService.resolveMediaUrl("/media/thumb.jpg")).toBe(
        "http://localhost:3000/media/thumb.jpg",
      );
    });

    it("parses WebVTT storyboard cues with xywh fragments", () => {
      const vtt = [
        "WEBVTT",
        "",
        "00:00:00.000 --> 00:00:05.000",
        "https://cdn.example.com/sprite.jpg#xywh=0,0,160,90",
        "",
        "00:05.000 --> 00:10.000",
        "/sprites/sprite2.jpg#xywh=160,0,160,90",
      ].join("\n");

      const cues = videoService.parseStoryboardVtt(vtt);

      expect(cues).toEqual([
        {
          startSeconds: 0,
          endSeconds: 5,
          imageUrl: "https://cdn.example.com/sprite.jpg",
          x: 0,
          y: 0,
          w: 160,
          h: 90,
        },
        {
          startSeconds: 5,
          endSeconds: 10,
          imageUrl: "http://localhost:3000/sprites/sprite2.jpg",
          x: 160,
          y: 0,
          w: 160,
          h: 90,
        },
      ]);
    });
  });

  describe("video endpoints", () => {
    it("watches video via GET /api/videos/:videoId/watch", async () => {
      const watchRes: WatchVideoRes = {
        videoId: "vid-1",
        authorId: "auth-1",
        title: "Demo",
        videoFile: "https://cdn.example.com/master.m3u8",
        views: 100,
        likesCount: 10,
        sharesCount: 2,
      };
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: watchRes });

      const result = await videoService.watchVideo("vid-1");

      expect(apiClient.get).toHaveBeenCalledWith("/api/videos/vid-1/watch");
      expect(result).toEqual(watchRes);
    });

    it("updates video via PATCH /api/videos/:videoId", async () => {
      const updated: VideoRes = {
        videoId: "vid-1",
        authorId: "auth-1",
        title: "Updated Title",
        views: 100,
        likesCount: 10,
        sharesCount: 2,
      };
      vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: updated });

      const result = await videoService.updateVideo("vid-1", {
        title: "Updated Title",
      });

      expect(apiClient.patch).toHaveBeenCalledWith("/api/videos/vid-1", {
        title: "Updated Title",
      });
      expect(result).toEqual(updated);
    });

    it("deletes video via DELETE /api/videos/:videoId", async () => {
      vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: undefined });

      await videoService.deleteVideo("vid-1");

      expect(apiClient.delete).toHaveBeenCalledWith("/api/videos/vid-1");
    });

    it("toggles like, gets reaction status, and shares video", async () => {
      const likeRes: VideoLikeRes = {
        videoId: "vid-1",
        isLiked: true,
        totalLikes: 11,
      };
      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: likeRes });
      const liked = await videoService.toggleLike("vid-1");
      expect(apiClient.post).toHaveBeenCalledWith("/api/videos/vid-1/like", {
        videoId: "vid-1",
      });
      expect(liked).toEqual(likeRes);

      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: likeRes });
      const status = await videoService.getReactionStatus("vid-1");
      expect(apiClient.get).toHaveBeenCalledWith(
        "/api/videos/vid-1/reaction-status",
      );
      expect(status).toEqual(likeRes);

      const shareRes: ShareVideoRes = {
        videoId: "vid-1",
        shareUrl: "https://mycast.vn/watch/vid-1",
        embedCode: "<iframe />",
        totalShares: 3,
      };
      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: shareRes });
      const shared = await videoService.shareVideo("vid-1", "FACEBOOK");
      expect(apiClient.post).toHaveBeenCalledWith("/api/videos/vid-1/share", {
        videoId: "vid-1",
        platform: "FACEBOOK",
      });
      expect(shared).toEqual(shareRes);
    });

    it("fetches author public videos via GET /api/videos/author/:authorId", async () => {
      const authorRes: PaginatedAuthorVideosRes = {
        data: [
          {
            videoId: "vid-1",
            authorId: "auth/1",
            title: "Author Video",
            description: "Desc",
            thumbnailUrl: "https://cdn.example.com/1.jpg",
            views: 50,
            likesCount: 5,
            sharesCount: 1,
            durationSeconds: 180,
            createdAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        total: 1,
        req: { page: 2, size: 12 },
      };
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: authorRes });

      const result = await videoService.getAuthorVideos("auth/1", 2, 12);

      expect(apiClient.get).toHaveBeenCalledWith(
        "/api/videos/author/auth%2F1",
        { params: { page: 2, size: 12 } },
      );
      expect(result).toEqual(authorRes);
    });

    it("propagates network errors without falling back to mock", async () => {
      vi.mocked(apiClient.get).mockRejectedValueOnce(new Error("Network Down"));

      await expect(videoService.watchVideo("vid-1")).rejects.toThrow(
        "Network Down",
      );
    });
  });

  describe("playlist & watch history endpoints", () => {
    const samplePlaylist: PlaylistRes = {
      playlistId: "pl-1",
      authorId: "auth-1",
      title: "My Playlist",
      visibility: "PUBLIC",
      videoIds: ["vid-1"],
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    it("handles playlist CRUD and video membership", async () => {
      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: samplePlaylist });
      await expect(
        videoService.createPlaylist({
          title: "My Playlist",
          visibility: "PUBLIC",
        }),
      ).resolves.toEqual(samplePlaylist);
      expect(apiClient.post).toHaveBeenCalledWith("/api/playlists", {
        title: "My Playlist",
        visibility: "PUBLIC",
      });

      vi.mocked(apiClient.patch).mockResolvedValueOnce({
        data: samplePlaylist,
      });
      await videoService.updatePlaylist("pl-1", { title: "Renamed" });
      expect(apiClient.patch).toHaveBeenCalledWith("/api/playlists/pl-1", {
        title: "Renamed",
      });

      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: samplePlaylist });
      await videoService.getPlaylist("pl-1");
      expect(apiClient.get).toHaveBeenCalledWith("/api/playlists/pl-1");

      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: samplePlaylist });
      await videoService.addVideoToPlaylist("pl-1", "vid-2");
      expect(apiClient.post).toHaveBeenCalledWith("/api/playlists/pl-1/videos", {
        playlistId: "pl-1",
        videoId: "vid-2",
      });

      vi.mocked(apiClient.delete).mockResolvedValueOnce({
        data: samplePlaylist,
      });
      await videoService.removeVideoFromPlaylist("pl-1", "vid-2");
      expect(apiClient.delete).toHaveBeenCalledWith(
        "/api/playlists/pl-1/videos/vid-2",
      );

      vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: undefined });
      await videoService.deletePlaylist("pl-1");
      expect(apiClient.delete).toHaveBeenCalledWith("/api/playlists/pl-1");
    });

    it("normalizes array responses for getPlaylistsByAuthor and getMyPlaylists", async () => {
      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: [samplePlaylist],
      });
      const byAuthor = await videoService.getPlaylistsByAuthor("auth-1", 1, 10);
      expect(byAuthor).toEqual({
        data: [samplePlaylist],
        total: 1,
        req: { page: 1, size: 10 },
      });

      vi.mocked(apiClient.get).mockResolvedValueOnce({
        data: { data: [samplePlaylist], total: 1, req: { page: 1, size: 10 } },
      });
      const mine = await videoService.getMyPlaylists(1, 10);
      expect(mine.total).toBe(1);
    });

    it("handles watch history get, remove, and clear", async () => {
      const historyRes: WatchHistoryRes = {
        data: [],
        total: 0,
        req: { page: 1, size: 10 },
      };
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: historyRes });
      await expect(videoService.getWatchHistory(1, 10)).resolves.toEqual(
        historyRes,
      );
      expect(apiClient.get).toHaveBeenCalledWith("/api/videos/history/me", {
        params: { page: 1, size: 10 },
      });

      vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: undefined });
      await videoService.removeFromWatchHistory("vid-1");
      expect(apiClient.delete).toHaveBeenCalledWith(
        "/api/videos/history/me/vid-1",
      );

      vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: undefined });
      await videoService.clearWatchHistory();
      expect(apiClient.delete).toHaveBeenCalledWith("/api/videos/history/me");
    });
  });
});

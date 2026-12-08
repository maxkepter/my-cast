import axios from "axios";
import { apiClient } from "@/lib/api-client";
import { tokenService } from "@/lib/token";
import {
  SharePlatform,
  ShareVideoRes,
  StoryboardCue,
  UpdateVideoReq,
  VideoLikeRes,
  VideoRes,
  WatchVideoRes,
} from "@/types/video";
import {
  CreatePlaylistReq,
  PaginatedPlaylistRes,
  PlaylistRes,
  UpdatePlaylistReq,
} from "@/types/playlist";
import { WatchHistoryRes } from "@/types/history";
import { MockVideoData, mockVideoService } from "./video.mock";

const USE_MOCK =
  process.env.NEXT_PUBLIC_USE_MOCK_VIDEO === "true" ||
  process.env.NODE_ENV === "test" ||
  false;

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

function shouldFallbackToMock(error: unknown): boolean {
  if (process.env.NODE_ENV !== "development") {
    return false;
  }
  if (axios.isAxiosError(error)) {
    // Only fall back when backend is unreachable (no HTTP response)
    return !error.response;
  }
  return false;
}

function normalizePaginatedPlaylists(
  payload: PaginatedPlaylistRes | PlaylistRes[],
  page: number,
  size: number,
): PaginatedPlaylistRes {
  if (Array.isArray(payload)) {
    return {
      data: payload,
      total: payload.length,
      req: { page, size },
    };
  }
  return {
    data: Array.isArray(payload?.data) ? payload.data : [],
    total: typeof payload?.total === "number" ? payload.total : 0,
    req: payload?.req ?? { page, size },
  };
}

function parseVttTimestamp(ts: string): number {
  const parts = ts.trim().split(":");
  if (parts.length === 3) {
    const hours = Number(parts[0]) || 0;
    const mins = Number(parts[1]) || 0;
    const secs = Number(parts[2]) || 0;
    return hours * 3600 + mins * 60 + secs;
  }
  if (parts.length === 2) {
    const mins = Number(parts[0]) || 0;
    const secs = Number(parts[1]) || 0;
    return mins * 60 + secs;
  }
  return Number(ts) || 0;
}

export function extractVideoErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { message?: string | string[]; error?: string }
      | undefined;
    if (Array.isArray(data?.message) && data.message.length > 0) {
      return data.message[0];
    }
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message;
    }
    if (typeof data?.error === "string" && data.error.trim()) {
      return data.error;
    }
    if (error.response?.status === 401) {
      return "Vui lòng đăng nhập để thực hiện thao tác này.";
    }
    if (error.response?.status === 403) {
      return "Bạn không có quyền truy cập nội dung này.";
    }
    if (error.response?.status === 404) {
      return "Không tìm thấy nội dung yêu cầu.";
    }
    if (error.response?.status === 409) {
      return "Dữ liệu bị trùng lặp hoặc video chưa sẵn sàng.";
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

export interface VideoServiceContract {
  resolveMediaUrl(pathOrUrl?: string | null): string;
  parseStoryboardVtt(rawVtt: string): StoryboardCue[];
  watchVideo(videoId: string): Promise<WatchVideoRes>;
  fetchStoryboardCues(vttUrl: string): Promise<StoryboardCue[]>;
  getVideo(videoId: string): Promise<VideoRes>;
  updateVideo(videoId: string, req: UpdateVideoReq): Promise<VideoRes>;
  deleteVideo(videoId: string): Promise<void>;
  toggleLike(videoId: string): Promise<VideoLikeRes>;
  getReactionStatus(videoId: string): Promise<VideoLikeRes>;
  shareVideo(videoId: string, platform?: SharePlatform): Promise<ShareVideoRes>;
  createPlaylist(req: CreatePlaylistReq): Promise<PlaylistRes>;
  updatePlaylist(
    playlistId: string,
    req: UpdatePlaylistReq,
  ): Promise<PlaylistRes>;
  deletePlaylist(playlistId: string): Promise<void>;
  addVideoToPlaylist(playlistId: string, videoId: string): Promise<PlaylistRes>;
  removeVideoFromPlaylist(
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes>;
  getPlaylist(playlistId: string): Promise<PlaylistRes>;
  getPlaylistsByAuthor(
    authorId: string,
    page?: number,
    size?: number,
  ): Promise<PaginatedPlaylistRes>;
  getMyPlaylists(page?: number, size?: number): Promise<PaginatedPlaylistRes>;
  getWatchHistory(page?: number, size?: number): Promise<WatchHistoryRes>;
  removeFromWatchHistory(videoId: string): Promise<void>;
  clearWatchHistory(): Promise<void>;
}

class VideoService implements VideoServiceContract {
  resolveMediaUrl(pathOrUrl?: string | null): string {
    if (!pathOrUrl) return "";
    const trimmed = pathOrUrl.trim();
    if (!trimmed) return "";
    if (
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("data:")
    ) {
      return trimmed;
    }
    const base = API_BASE_URL.replace(/\/+$/, "");
    const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    return `${base}${path}`;
  }

  parseStoryboardVtt(rawVtt: string): StoryboardCue[] {
    if (!rawVtt || typeof rawVtt !== "string") return [];
    const lines = rawVtt.replace(/\r\n/g, "\n").split("\n");
    const cues: StoryboardCue[] = [];

    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line || line === "WEBVTT" || line.startsWith("NOTE")) {
        i += 1;
        continue;
      }

      if (line.includes("-->")) {
        const [startRaw, endRaw] = line.split("-->").map((part) => part.trim());
        const startSeconds = parseVttTimestamp(startRaw.split(/\s+/)[0]);
        const endSeconds = parseVttTimestamp(endRaw.split(/\s+/)[0]);

        i += 1;
        let payloadLine = "";
        while (i < lines.length && lines[i].trim() !== "") {
          if (!payloadLine) {
            payloadLine = lines[i].trim();
          }
          i += 1;
        }

        if (payloadLine) {
          const [rawUrl, fragment] = payloadLine.split("#");
          let x = 0;
          let y = 0;
          let w = 160;
          let h = 90;
          if (fragment && fragment.startsWith("xywh=")) {
            const nums = fragment
              .slice(5)
              .split(",")
              .map((n) => Number.parseInt(n.trim(), 10));
            if (nums.length === 4 && nums.every((n) => !Number.isNaN(n))) {
              [x, y, w, h] = nums;
            }
          }
          cues.push({
            startSeconds,
            endSeconds,
            imageUrl: this.resolveMediaUrl(rawUrl),
            x,
            y,
            w,
            h,
          });
        }
      } else {
        i += 1;
      }
    }

    return cues;
  }

  async watchVideo(videoId: string): Promise<WatchVideoRes> {
    if (USE_MOCK) {
      return mockVideoService.watchVideo(videoId);
    }
    try {
      const res = await apiClient.get<WatchVideoRes>(
        `/api/videos/${videoId}/watch`,
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.watchVideo(videoId);
      }
      throw error;
    }
  }

  async fetchStoryboardCues(vttUrl: string): Promise<StoryboardCue[]> {
    if (!vttUrl) return [];
    if (USE_MOCK && vttUrl.startsWith("mock://")) {
      return this.parseStoryboardVtt(MockVideoData.sampleStoryboardVtt);
    }

    const resolvedUrl = this.resolveMediaUrl(vttUrl);
    if (!resolvedUrl) return [];

    try {
      const headers: Record<string, string> = {};
      if (typeof window !== "undefined") {
        const reqOrigin = new URL(resolvedUrl, window.location.origin).origin;
        const apiOrigin = new URL(API_BASE_URL, window.location.origin).origin;
        const token = tokenService.getAccessToken();
        if (reqOrigin === apiOrigin && token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      const response = await fetch(resolvedUrl, { headers });
      if (!response.ok) {
        return [];
      }
      const rawVtt = await response.text();
      return this.parseStoryboardVtt(rawVtt);
    } catch {
      return [];
    }
  }

  async getVideo(videoId: string): Promise<VideoRes> {
    if (USE_MOCK) {
      return mockVideoService.getVideo(videoId);
    }
    try {
      const res = await apiClient.get<VideoRes>(`/api/videos/${videoId}`);
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.getVideo(videoId);
      }
      throw error;
    }
  }

  async updateVideo(videoId: string, req: UpdateVideoReq): Promise<VideoRes> {
    if (USE_MOCK) {
      return mockVideoService.updateVideo(videoId, req);
    }
    try {
      const res = await apiClient.patch<VideoRes>(
        `/api/videos/${videoId}`,
        req,
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.updateVideo(videoId, req);
      }
      throw error;
    }
  }

  async deleteVideo(videoId: string): Promise<void> {
    if (USE_MOCK) {
      return mockVideoService.deleteVideo(videoId);
    }
    try {
      await apiClient.delete(`/api/videos/${videoId}`);
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.deleteVideo(videoId);
      }
      throw error;
    }
  }

  async toggleLike(videoId: string): Promise<VideoLikeRes> {
    if (USE_MOCK) {
      return mockVideoService.toggleLike({ videoId });
    }
    try {
      const res = await apiClient.post<VideoLikeRes>(
        `/api/videos/${videoId}/like`,
        { videoId },
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.toggleLike({ videoId });
      }
      throw error;
    }
  }

  async getReactionStatus(videoId: string): Promise<VideoLikeRes> {
    if (USE_MOCK) {
      return mockVideoService.getReactionStatus(videoId);
    }
    try {
      const res = await apiClient.get<VideoLikeRes>(
        `/api/videos/${videoId}/reaction-status`,
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.getReactionStatus(videoId);
      }
      throw error;
    }
  }

  async shareVideo(
    videoId: string,
    platform: SharePlatform = "DIRECT_LINK",
  ): Promise<ShareVideoRes> {
    if (USE_MOCK) {
      return mockVideoService.shareVideo({ videoId, platform });
    }
    try {
      const res = await apiClient.post<ShareVideoRes>(
        `/api/videos/${videoId}/share`,
        {
          videoId,
          platform,
        },
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.shareVideo({ videoId, platform });
      }
      throw error;
    }
  }

  async createPlaylist(req: CreatePlaylistReq): Promise<PlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.createPlaylist(req);
    }
    try {
      const res = await apiClient.post<PlaylistRes>("/api/playlists", req);
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.createPlaylist(req);
      }
      throw error;
    }
  }

  async updatePlaylist(
    playlistId: string,
    req: UpdatePlaylistReq,
  ): Promise<PlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.updatePlaylist(playlistId, req);
    }
    try {
      const res = await apiClient.patch<PlaylistRes>(
        `/api/playlists/${playlistId}`,
        req,
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.updatePlaylist(playlistId, req);
      }
      throw error;
    }
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    if (USE_MOCK) {
      return mockVideoService.deletePlaylist(playlistId);
    }
    try {
      await apiClient.delete(`/api/playlists/${playlistId}`);
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.deletePlaylist(playlistId);
      }
      throw error;
    }
  }

  async addVideoToPlaylist(
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.addVideoToPlaylist({ playlistId, videoId });
    }
    try {
      const res = await apiClient.post<PlaylistRes>(
        `/api/playlists/${playlistId}/videos`,
        {
          playlistId,
          videoId,
        },
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.addVideoToPlaylist({ playlistId, videoId });
      }
      throw error;
    }
  }

  async removeVideoFromPlaylist(
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.removeVideoFromPlaylist(playlistId, videoId);
    }
    try {
      const res = await apiClient.delete<PlaylistRes>(
        `/api/playlists/${playlistId}/videos/${videoId}`,
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.removeVideoFromPlaylist(playlistId, videoId);
      }
      throw error;
    }
  }

  async getPlaylist(playlistId: string): Promise<PlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.getPlaylist(playlistId);
    }
    try {
      const res = await apiClient.get<PlaylistRes>(
        `/api/playlists/${playlistId}`,
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.getPlaylist(playlistId);
      }
      throw error;
    }
  }

  async getPlaylistsByAuthor(
    authorId: string,
    page = 1,
    size = 10,
  ): Promise<PaginatedPlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.getPlaylists(authorId, page, size);
    }
    try {
      const res = await apiClient.get<PaginatedPlaylistRes | PlaylistRes[]>(
        `/api/playlists/author/${authorId}`,
        {
          params: { page, size },
        },
      );
      return normalizePaginatedPlaylists(res.data, page, size);
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.getPlaylists(authorId, page, size);
      }
      throw error;
    }
  }

  async getMyPlaylists(page = 1, size = 10): Promise<PaginatedPlaylistRes> {
    if (USE_MOCK) {
      return mockVideoService.getPlaylists("me", page, size);
    }
    try {
      const res = await apiClient.get<PaginatedPlaylistRes | PlaylistRes[]>(
        "/api/playlists/me",
        {
          params: { page, size },
        },
      );
      return normalizePaginatedPlaylists(res.data, page, size);
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.getPlaylists("me", page, size);
      }
      throw error;
    }
  }

  async getWatchHistory(page = 1, size = 10): Promise<WatchHistoryRes> {
    if (USE_MOCK) {
      return mockVideoService.getWatchHistory(page, size);
    }
    try {
      const res = await apiClient.get<WatchHistoryRes>(
        "/api/videos/history/me",
        {
          params: { page, size },
        },
      );
      return res.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.getWatchHistory(page, size);
      }
      throw error;
    }
  }

  async removeFromWatchHistory(videoId: string): Promise<void> {
    if (USE_MOCK) {
      return mockVideoService.removeFromWatchHistory(videoId);
    }
    try {
      await apiClient.delete(`/api/videos/history/me/${videoId}`);
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.removeFromWatchHistory(videoId);
      }
      throw error;
    }
  }

  async clearWatchHistory(): Promise<void> {
    if (USE_MOCK) {
      return mockVideoService.clearWatchHistory();
    }
    try {
      await apiClient.delete("/api/videos/history/me");
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockVideoService.clearWatchHistory();
      }
      throw error;
    }
  }
}

export const videoService = new VideoService();

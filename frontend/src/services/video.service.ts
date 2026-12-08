import axios from "axios";
import { apiClient } from "@/lib/api-client";
import { tokenService } from "@/lib/token";
import {
  PaginatedLikedVideosRes,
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

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

export interface AuthorVideoItem {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: string;
}

export interface PaginatedAuthorVideosRes {
  data: AuthorVideoItem[];
  total: number;
  req: {
    page: number;
    size: number;
  };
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
  updateVideo(videoId: string, req: UpdateVideoReq): Promise<VideoRes>;
  deleteVideo(videoId: string): Promise<void>;
  toggleLike(videoId: string): Promise<VideoLikeRes>;
  getReactionStatus(videoId: string): Promise<VideoLikeRes>;
  shareVideo(videoId: string, platform?: SharePlatform): Promise<ShareVideoRes>;
  getAuthorVideos(
    authorId: string,
    page?: number,
    size?: number,
  ): Promise<PaginatedAuthorVideosRes>;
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
  getMyLikedVideos(
    page?: number,
    size?: number,
  ): Promise<PaginatedLikedVideosRes>;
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
    const res = await apiClient.get<WatchVideoRes>(
      `/api/videos/${videoId}/watch`,
    );
    return res.data;
  }

  async fetchStoryboardCues(vttUrl: string): Promise<StoryboardCue[]> {
    if (!vttUrl) return [];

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

  async updateVideo(videoId: string, req: UpdateVideoReq): Promise<VideoRes> {
    const res = await apiClient.patch<VideoRes>(
      `/api/videos/${videoId}`,
      req,
    );
    return res.data;
  }

  async deleteVideo(videoId: string): Promise<void> {
    await apiClient.delete(`/api/videos/${videoId}`);
  }

  async toggleLike(videoId: string): Promise<VideoLikeRes> {
    const res = await apiClient.post<VideoLikeRes>(
      `/api/videos/${videoId}/like`,
      { videoId },
    );
    return res.data;
  }

  async getReactionStatus(videoId: string): Promise<VideoLikeRes> {
    const res = await apiClient.get<VideoLikeRes>(
      `/api/videos/${videoId}/reaction-status`,
    );
    return res.data;
  }

  async shareVideo(
    videoId: string,
    platform: SharePlatform = "DIRECT_LINK",
  ): Promise<ShareVideoRes> {
    const res = await apiClient.post<ShareVideoRes>(
      `/api/videos/${videoId}/share`,
      {
        videoId,
        platform,
      },
    );
    return res.data;
  }

  async getAuthorVideos(
    authorId: string,
    page = 1,
    size = 20,
  ): Promise<PaginatedAuthorVideosRes> {
    const res = await apiClient.get<PaginatedAuthorVideosRes>(
      `/api/videos/author/${encodeURIComponent(authorId)}`,
      {
        params: { page, size },
      },
    );
    return res.data;
  }

  async createPlaylist(req: CreatePlaylistReq): Promise<PlaylistRes> {
    const res = await apiClient.post<PlaylistRes>("/api/playlists", req);
    return res.data;
  }

  async updatePlaylist(
    playlistId: string,
    req: UpdatePlaylistReq,
  ): Promise<PlaylistRes> {
    const res = await apiClient.patch<PlaylistRes>(
      `/api/playlists/${playlistId}`,
      req,
    );
    return res.data;
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    await apiClient.delete(`/api/playlists/${playlistId}`);
  }

  async addVideoToPlaylist(
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes> {
    const res = await apiClient.post<PlaylistRes>(
      `/api/playlists/${playlistId}/videos`,
      {
        playlistId,
        videoId,
      },
    );
    return res.data;
  }

  async removeVideoFromPlaylist(
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes> {
    const res = await apiClient.delete<PlaylistRes>(
      `/api/playlists/${playlistId}/videos/${videoId}`,
    );
    return res.data;
  }

  async getPlaylist(playlistId: string): Promise<PlaylistRes> {
    const res = await apiClient.get<PlaylistRes>(
      `/api/playlists/${playlistId}`,
    );
    return res.data;
  }

  async getPlaylistsByAuthor(
    authorId: string,
    page = 1,
    size = 10,
  ): Promise<PaginatedPlaylistRes> {
    const res = await apiClient.get<PaginatedPlaylistRes | PlaylistRes[]>(
      `/api/playlists/author/${authorId}`,
      {
        params: { page, size },
      },
    );
    return normalizePaginatedPlaylists(res.data, page, size);
  }

  async getMyPlaylists(page = 1, size = 10): Promise<PaginatedPlaylistRes> {
    const res = await apiClient.get<PaginatedPlaylistRes | PlaylistRes[]>(
      "/api/playlists/me",
      {
        params: { page, size },
      },
    );
    return normalizePaginatedPlaylists(res.data, page, size);
  }

  async getMyLikedVideos(
    page = 1,
    size = 12,
  ): Promise<PaginatedLikedVideosRes> {
    const res = await apiClient.get<PaginatedLikedVideosRes>(
      "/api/videos/liked/me",
      {
        params: { page, size },
      },
    );
    return res.data;
  }

  async getWatchHistory(page = 1, size = 10): Promise<WatchHistoryRes> {
    const res = await apiClient.get<WatchHistoryRes>(
      "/api/videos/history/me",
      {
        params: { page, size },
      },
    );
    return res.data;
  }

  async removeFromWatchHistory(videoId: string): Promise<void> {
    await apiClient.delete(`/api/videos/history/me/${videoId}`);
  }

  async clearWatchHistory(): Promise<void> {
    await apiClient.delete("/api/videos/history/me");
  }
}

export const videoService = new VideoService();

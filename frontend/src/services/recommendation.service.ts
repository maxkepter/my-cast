import axios from "axios";
import { apiClient } from "@/lib/api-client";
import {
  HomeRecommendationRes,
  WatchRecommendationRes,
} from "@/types/recommendation";

export interface RecommendationServiceContract {
  getHomeRecommendations(
    isAuthenticated?: boolean,
  ): Promise<HomeRecommendationRes>;
  getWatchRecommendations(videoId: string): Promise<WatchRecommendationRes>;
}

export function extractRecommendationErrorMessage(
  error: unknown,
  fallback = "Không thể tải danh sách video đề xuất.",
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
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export class RecommendationService implements RecommendationServiceContract {
  async getHomeRecommendations(
    _isAuthenticated = false,
  ): Promise<HomeRecommendationRes> {
    void _isAuthenticated;
    const response = await apiClient.get<HomeRecommendationRes>(
      "/recommendations/home",
    );
    return response.data;
  }

  async getWatchRecommendations(
    videoId: string,
  ): Promise<WatchRecommendationRes> {
    const response = await apiClient.get<WatchRecommendationRes>(
      `/recommendations/watch/${encodeURIComponent(videoId)}`,
    );
    return response.data;
  }
}

export const recommendationService = new RecommendationService();

import { apiClient } from "@/lib/api-client";
import { extractApiErrorMessage } from "../lib/http-error";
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
  return extractApiErrorMessage(error, {
    fallback,
    arrayMode: "first",
    includeDataError: true,
  });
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

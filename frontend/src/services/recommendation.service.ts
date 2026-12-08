import axios from "axios";
import { apiClient } from "@/lib/api-client";
import {
  HomeRecommendationRes,
  WatchRecommendationRes,
} from "@/types/recommendation";
import { mockRecommendationService } from "./recommendation.mock";

export interface RecommendationServiceContract {
  getHomeRecommendations(
    isAuthenticated?: boolean,
  ): Promise<HomeRecommendationRes>;
  getWatchRecommendations(videoId: string): Promise<WatchRecommendationRes>;
}

export const isMockRecommendationEnabled = (): boolean => {
  return process.env.NEXT_PUBLIC_USE_MOCK_VIDEO === "true";
};

function shouldFallbackToMock(error: unknown): boolean {
  if (process.env.NODE_ENV !== "development") {
    return false;
  }
  if (axios.isAxiosError(error)) {
    return !error.response;
  }
  return false;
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
    isAuthenticated = false,
  ): Promise<HomeRecommendationRes> {
    if (isMockRecommendationEnabled()) {
      return mockRecommendationService.getHomeRecommendations(isAuthenticated);
    }

    try {
      const response = await apiClient.get<HomeRecommendationRes>(
        "/recommendations/home",
      );
      return response.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockRecommendationService.getHomeRecommendations(isAuthenticated);
      }
      throw error;
    }
  }

  async getWatchRecommendations(
    videoId: string,
  ): Promise<WatchRecommendationRes> {
    if (isMockRecommendationEnabled()) {
      return mockRecommendationService.getWatchRecommendations(videoId);
    }

    try {
      const response = await apiClient.get<WatchRecommendationRes>(
        `/recommendations/watch/${encodeURIComponent(videoId)}`,
      );
      return response.data;
    } catch (error) {
      if (shouldFallbackToMock(error)) {
        return mockRecommendationService.getWatchRecommendations(videoId);
      }
      throw error;
    }
  }
}

export const recommendationService = new RecommendationService();

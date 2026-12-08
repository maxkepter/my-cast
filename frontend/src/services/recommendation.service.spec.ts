import { beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError } from "axios";
import { apiClient } from "@/lib/api-client";
import {
  extractRecommendationErrorMessage,
  RecommendationService,
  recommendationService,
} from "./recommendation.service";
import {
  HomeRecommendationRes,
  WatchRecommendationRes,
} from "@/types/recommendation";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

const sampleHomeFixture: HomeRecommendationRes = {
  isAuthenticated: true,
  feedMode: "SUBSCRIPTIONS_MIXED_TRENDING_7D",
  feed: [
    {
      videoId: "vid-1",
      authorId: "auth-1",
      title: "MyCast Architecture",
      description: "Overview",
      thumbnailUrl: "https://cdn.example.com/1.jpg",
      views: 1500,
      likesCount: 120,
      sharesCount: 15,
      durationSeconds: 420,
      createdAt: "2026-12-01T00:00:00.000Z",
      source: "SUBSCRIPTION",
      channel: {
        channelId: "ch-1",
        ownerId: "auth-1",
        name: "MyCast Official",
        handle: "@mycast",
        avatarUrl: "",
      },
    },
  ],
  recentHistory: [],
};

const sampleWatchFixture: WatchRecommendationRes = {
  currentVideoId: "vid-1/2",
  total: 1,
  items: sampleHomeFixture.feed,
};

describe("RecommendationService", () => {
  let service: RecommendationService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RecommendationService();
  });

  it("exports a singleton recommendationService instance", () => {
    expect(recommendationService).toBeInstanceOf(RecommendationService);
  });

  it("fetches home recommendations via GET /recommendations/home", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: sampleHomeFixture });

    const result = await service.getHomeRecommendations();

    expect(apiClient.get).toHaveBeenCalledWith("/recommendations/home");
    expect(result).toEqual(sampleHomeFixture);
  });

  it("fetches watch recommendations via GET /recommendations/watch/:videoId with URI encoding", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      data: sampleWatchFixture,
    });

    const result = await service.getWatchRecommendations("vid-1/2");

    expect(apiClient.get).toHaveBeenCalledWith(
      "/recommendations/watch/vid-1%2F2",
    );
    expect(result).toEqual(sampleWatchFixture);
  });

  it("propagates network errors without falling back to mock data", async () => {
    const networkError = new AxiosError("Network Error", "ERR_NETWORK");
    vi.mocked(apiClient.get).mockRejectedValueOnce(networkError);

    await expect(service.getHomeRecommendations()).rejects.toThrow(
      "Network Error",
    );
  });

  it("propagates HTTP errors when backend returns an error response", async () => {
    const notFoundError = new AxiosError(
      "Not Found",
      "ERR_BAD_REQUEST",
      undefined,
      undefined,
      {
        status: 404,
        statusText: "Not Found",
        headers: {},
        config: {} as never,
        data: { message: "Video not found" },
      },
    );
    vi.mocked(apiClient.get).mockRejectedValueOnce(notFoundError);

    await expect(
      service.getWatchRecommendations("missing-id"),
    ).rejects.toThrow("Not Found");
  });
});

describe("extractRecommendationErrorMessage", () => {
  it("extracts array or string message from AxiosError and falls back cleanly", () => {
    const arrayErr = new AxiosError(
      "Bad Request",
      "ERR_BAD_REQUEST",
      undefined,
      undefined,
      {
        status: 400,
        statusText: "Bad Request",
        headers: {},
        config: {} as never,
        data: { message: ["videoId must be a UUID"] },
      },
    );
    expect(extractRecommendationErrorMessage(arrayErr)).toBe(
      "videoId must be a UUID",
    );

    const stringErr = new AxiosError(
      "Server Error",
      "ERR_BAD_RESPONSE",
      undefined,
      undefined,
      {
        status: 500,
        statusText: "Internal Server Error",
        headers: {},
        config: {} as never,
        data: { message: "Redis unavailable" },
      },
    );
    expect(extractRecommendationErrorMessage(stringErr)).toBe(
      "Redis unavailable",
    );

    expect(extractRecommendationErrorMessage(new Error("Timeout"))).toBe(
      "Timeout",
    );
    expect(extractRecommendationErrorMessage(null, "Fallback error")).toBe(
      "Fallback error",
    );
  });
});

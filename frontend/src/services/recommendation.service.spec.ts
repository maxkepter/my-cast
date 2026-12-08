import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AxiosError } from "axios";
import { apiClient } from "@/lib/api-client";
import {
  extractRecommendationErrorMessage,
  RecommendationService,
  recommendationService,
} from "./recommendation.service";
import {
  MockRecommendationService,
  mockRecommendationService,
} from "./recommendation.mock";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

describe("RecommendationService", () => {
  let service: RecommendationService;
  const originalUseMock = process.env.NEXT_PUBLIC_USE_MOCK_VIDEO;
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_USE_MOCK_VIDEO;
    vi.stubEnv("NODE_ENV", "test");
    service = new RecommendationService();
  });

  afterEach(() => {
    if (originalUseMock !== undefined) {
      process.env.NEXT_PUBLIC_USE_MOCK_VIDEO = originalUseMock;
    } else {
      delete process.env.NEXT_PUBLIC_USE_MOCK_VIDEO;
    }
    if (originalNodeEnv !== undefined) {
      vi.stubEnv("NODE_ENV", originalNodeEnv);
    } else {
      vi.unstubAllEnvs();
    }
  });

  it("exports a singleton recommendationService instance", () => {
    expect(recommendationService).toBeInstanceOf(RecommendationService);
  });

  it("fetches home recommendations via GET /recommendations/home", async () => {
    const fixture = await mockRecommendationService.getHomeRecommendations(true);
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: fixture });

    const result = await service.getHomeRecommendations(true);

    expect(apiClient.get).toHaveBeenCalledWith("/recommendations/home");
    expect(result).toEqual(fixture);
  });

  it("fetches watch recommendations via GET /recommendations/watch/:videoId with URI encoding", async () => {
    const fixture =
      await mockRecommendationService.getWatchRecommendations("vid-1/2");
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: fixture });

    const result = await service.getWatchRecommendations("vid-1/2");

    expect(apiClient.get).toHaveBeenCalledWith(
      "/recommendations/watch/vid-1%2F2",
    );
    expect(result).toEqual(fixture);
  });

  it("delegates to mockRecommendationService when NEXT_PUBLIC_USE_MOCK_VIDEO is true", async () => {
    process.env.NEXT_PUBLIC_USE_MOCK_VIDEO = "true";

    const guestResult = await service.getHomeRecommendations(false);
    const watchResult = await service.getWatchRecommendations("trend-7d-1");

    expect(apiClient.get).not.toHaveBeenCalled();
    expect(guestResult.feedMode).toBe("GUEST_TRENDING_7D");
    expect(guestResult.feed).toHaveLength(30);
    expect(guestResult.recentHistory).toEqual([]);
    expect(watchResult.items.length).toBeLessThanOrEqual(40);
    expect(
      watchResult.items.some((item) => item.videoId === "trend-7d-1"),
    ).toBe(false);
  });

  it("falls back to mock in development when backend is unreachable", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const networkError = new AxiosError("Network Error", "ERR_NETWORK");
    vi.mocked(apiClient.get).mockRejectedValueOnce(networkError);

    const result = await service.getHomeRecommendations(false);

    expect(result.feedMode).toBe("GUEST_TRENDING_7D");
    expect(result.feed).toHaveLength(30);
  });

  it("propagates HTTP errors in development when backend returns a response", async () => {
    vi.stubEnv("NODE_ENV", "development");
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

  it("propagates network errors outside development mode", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const networkError = new AxiosError("Network Error", "ERR_NETWORK");
    vi.mocked(apiClient.get).mockRejectedValueOnce(networkError);

    await expect(service.getHomeRecommendations(false)).rejects.toThrow(
      "Network Error",
    );
  });
});

describe("MockRecommendationService", () => {
  let mockService: MockRecommendationService;

  beforeEach(() => {
    mockService = new MockRecommendationService();
  });

  it("returns 30 trending videos and empty recentHistory for guests", async () => {
    const res = await mockService.getHomeRecommendations(false);

    expect(res.isAuthenticated).toBe(false);
    expect(res.feedMode).toBe("GUEST_TRENDING_7D");
    expect(res.feed).toHaveLength(30);
    expect(res.recentHistory).toEqual([]);
    expect(res.feed.every((item) => item.source === "TRENDING_7D")).toBe(true);
  });

  it("returns 30 mixed videos and 10 recentHistory items for authenticated users", async () => {
    const res = await mockService.getHomeRecommendations(true);

    expect(res.isAuthenticated).toBe(true);
    expect(res.feedMode).toBe("SUBSCRIPTIONS_MIXED_TRENDING_7D");
    expect(res.feed).toHaveLength(30);
    expect(res.recentHistory).toHaveLength(10);
    expect(res.recentHistory.every((item) => Boolean(item.watchedAt))).toBe(
      true,
    );
  });

  it("returns at most 40 watch recommendations excluding the current videoId", async () => {
    const targetId = "channel-7d-1";
    const res = await mockService.getWatchRecommendations(targetId);

    expect(res.currentVideoId).toBe(targetId);
    expect(res.items.length).toBeLessThanOrEqual(40);
    expect(res.total).toBe(res.items.length);
    expect(res.items.some((item) => item.videoId === targetId)).toBe(false);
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

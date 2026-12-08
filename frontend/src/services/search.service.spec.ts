import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import { searchService } from "./search.service";
import type { SearchResponse, SearchSuggestionsResponse } from "@/types/search";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

describe("SearchService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("search", () => {
    it("calls GET /search with trimmed query, default params, and signal", async () => {
      const mockResponse: SearchResponse = {
        query: "mycast",
        type: "ALL",
        sort: "RELEVANCE",
        page: 1,
        size: 20,
        total: 1,
        hasMore: false,
        counts: { all: 1, videos: 1, playlists: 0, channels: 0 },
        items: [],
      };
      vi.mocked(apiClient.get).mockResolvedValue({ data: mockResponse });

      const controller = new AbortController();
      const result = await searchService.search(
        { q: "  mycast  " },
        controller.signal,
      );

      expect(apiClient.get).toHaveBeenCalledWith("/search", {
        params: {
          q: "mycast",
          type: "ALL",
          sort: "RELEVANCE",
          page: 1,
          size: 20,
        },
        signal: controller.signal,
      });
      expect(result).toEqual(mockResponse);
    });

    it("forwards custom type, sort, page, and size params", async () => {
      const mockResponse: SearchResponse = {
        query: "podcast",
        type: "VIDEO",
        sort: "VIEWS",
        page: 2,
        size: 10,
        total: 25,
        hasMore: true,
        counts: { all: 30, videos: 25, playlists: 3, channels: 2 },
        items: [],
      };
      vi.mocked(apiClient.get).mockResolvedValue({ data: mockResponse });

      const result = await searchService.search({
        q: "podcast",
        type: "VIDEO",
        sort: "VIEWS",
        page: 2,
        size: 10,
      });

      expect(apiClient.get).toHaveBeenCalledWith("/search", {
        params: {
          q: "podcast",
          type: "VIDEO",
          sort: "VIEWS",
          page: 2,
          size: 10,
        },
        signal: undefined,
      });
      expect(result).toEqual(mockResponse);
    });

    it("propagates network errors without falling back to mock data", async () => {
      vi.mocked(apiClient.get).mockRejectedValue(new Error("Network error"));

      await expect(searchService.search({ q: "mycast" })).rejects.toThrow(
        "Network error",
      );
    });
  });

  describe("getSuggestions", () => {
    it("returns empty suggestions immediately when query is blank", async () => {
      const result = await searchService.getSuggestions("   ");

      expect(apiClient.get).not.toHaveBeenCalled();
      expect(result).toEqual({ query: "", suggestions: [] });
    });

    it("calls GET /search/suggestions with trimmed query, limit, and signal", async () => {
      const mockResponse: SearchSuggestionsResponse = {
        query: "mycast",
        suggestions: [
          {
            type: "CHANNEL",
            entityId: "ch-1",
            text: "MyCast Official",
            subtitle: "@mycast_official",
            thumbnailUrl: "https://cdn.example.com/avatar.jpg",
            targetHref: "/channel/mycast_official",
          },
        ],
      };
      vi.mocked(apiClient.get).mockResolvedValue({ data: mockResponse });

      const controller = new AbortController();
      const result = await searchService.getSuggestions(
        " mycast ",
        5,
        controller.signal,
      );

      expect(apiClient.get).toHaveBeenCalledWith("/search/suggestions", {
        params: {
          q: "mycast",
          limit: 5,
        },
        signal: controller.signal,
      });
      expect(result).toEqual(mockResponse);
    });

    it("propagates errors from /search/suggestions", async () => {
      vi.mocked(apiClient.get).mockRejectedValue(new Error("Server 500"));

      await expect(searchService.getSuggestions("mycast")).rejects.toThrow(
        "Server 500",
      );
    });
  });
});

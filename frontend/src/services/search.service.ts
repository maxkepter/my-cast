import { apiClient } from "@/lib/api-client";
import {
  SearchQueryParams,
  SearchResponse,
  SearchServiceContract,
  SearchSuggestionsResponse,
} from "@/types/search";

class SearchService implements SearchServiceContract {
  async search(
    params: SearchQueryParams,
    signal?: AbortSignal,
  ): Promise<SearchResponse> {
    const trimmed = params.q.trim();
    const res = await apiClient.get<SearchResponse>("/search", {
      params: {
        q: trimmed,
        type: params.type ?? "ALL",
        sort: params.sort ?? "RELEVANCE",
        page: params.page ?? 1,
        size: params.size ?? 20,
      },
      signal,
    });
    return res.data;
  }

  async getSuggestions(
    query: string,
    limit = 8,
    signal?: AbortSignal,
  ): Promise<SearchSuggestionsResponse> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { query: "", suggestions: [] };
    }
    const res = await apiClient.get<SearchSuggestionsResponse>(
      "/search/suggestions",
      {
        params: {
          q: trimmed,
          limit,
        },
        signal,
      },
    );
    return res.data;
  }
}

export const searchService: SearchServiceContract = new SearchService();

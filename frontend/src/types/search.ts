export type SearchResultType = "ALL" | "VIDEO" | "PLAYLIST" | "CHANNEL";
export type SearchSortBy = "RELEVANCE" | "VIEWS" | "NEWEST";
export type SearchSuggestionType = "CHANNEL" | "VIDEO" | "PLAYLIST";

export interface SearchChannelSummary {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  avatarUrl: string;
}

export interface SearchVideoItem {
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
  channel: SearchChannelSummary | null;
}

export interface SearchPlaylistItem {
  playlistId: string;
  authorId: string;
  title: string;
  description: string;
  videoCount: number;
  thumbnailUrl: string;
  createdAt: string;
  updatedAt: string;
  channel: SearchChannelSummary | null;
}

export interface SearchChannelItem {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  followersCount: number;
  totalVideos: number;
  totalViews: number;
  createdAt: string;
  isFollowedByViewer?: boolean;
}

export interface SearchResultItem {
  itemType: "VIDEO" | "PLAYLIST" | "CHANNEL";
  score: number;
  video?: SearchVideoItem;
  playlist?: SearchPlaylistItem;
  channel?: SearchChannelItem;
}

export interface SearchCounts {
  all: number;
  videos: number;
  playlists: number;
  channels: number;
}

export interface SearchResponse {
  query: string;
  type: SearchResultType;
  sort: SearchSortBy;
  page: number;
  size: number;
  total: number;
  hasMore: boolean;
  counts: SearchCounts;
  items: SearchResultItem[];
}

export interface SearchSuggestionItem {
  type: SearchSuggestionType;
  entityId: string;
  text: string;
  subtitle: string;
  thumbnailUrl: string;
  targetHref: string;
}

export interface SearchSuggestionsResponse {
  query: string;
  suggestions: SearchSuggestionItem[];
}

export interface SearchQueryParams {
  q: string;
  type?: SearchResultType;
  sort?: SearchSortBy;
  page?: number;
  size?: number;
}

export interface SearchServiceContract {
  search(
    params: SearchQueryParams,
    signal?: AbortSignal,
  ): Promise<SearchResponse>;
  getSuggestions(
    query: string,
    limit?: number,
    signal?: AbortSignal,
  ): Promise<SearchSuggestionsResponse>;
}

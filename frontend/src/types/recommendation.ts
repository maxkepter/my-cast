export interface RecommendedChannelRes {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  avatarUrl: string;
}

export type RecommendationSourceTag =
  | "TRENDING_7D"
  | "SUBSCRIPTION"
  | "CHANNEL_TRENDING_7D"
  | "WATCH_HISTORY";

export type HomeFeedMode =
  | "GUEST_TRENDING_7D"
  | "SUBSCRIPTIONS_ONLY"
  | "SUBSCRIPTIONS_MIXED_TRENDING_7D";

export interface RecommendedVideoItemRes {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnail: string;
  views: number;
  views7d: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: string;
  watchedAt?: string | null;
  source: RecommendationSourceTag;
  channel: RecommendedChannelRes | null;
}

export interface HomeRecommendationRes {
  isAuthenticated: boolean;
  feedMode: HomeFeedMode;
  feed: RecommendedVideoItemRes[];
  recentHistory: RecommendedVideoItemRes[];
}

export interface WatchRecommendationRes {
  currentVideoId: string;
  channelOwnerId: string;
  total: number;
  items: RecommendedVideoItemRes[];
}

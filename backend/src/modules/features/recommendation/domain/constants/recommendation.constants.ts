export const HOME_FEED_LIMIT = 30;
export const HOME_RECENT_HISTORY_LIMIT = 10;
export const CHANNEL_TRENDING_LIMIT = 20;
export const CHANNEL_TRENDING_FETCH_LIMIT = CHANNEL_TRENDING_LIMIT + 1;
export const WATCH_RECOMMENDATION_MAX = 40;
export const TRENDING_CACHE_TTL_SECONDS = 60;

export const RECOMMENDATION_GLOBAL_TRENDING_CACHE_KEY =
  'recommendation:trending:7d:global';

export const buildChannelTrendingCacheKey = (authorId: string): string =>
  `recommendation:trending:7d:channel:${authorId}`;

import { Injectable } from '@nestjs/common';
import {
  CHANNEL_TRENDING_LIMIT,
  HOME_FEED_LIMIT,
  WATCH_RECOMMENDATION_MAX,
} from '../constants/recommendation.constants';
import {
  HomeFeedMode,
  RecommendationSourceTag,
} from '../enums/recommendation.enum';

export type ShuffleFn = <T>(items: readonly T[]) => T[];

export interface BuildHomeFeedParams<T extends { videoId: string }> {
  isAuthenticated?: boolean;
  subscriptionVideos?: readonly T[];
  trendingVideos: readonly T[];
  limit?: number;
  shuffleFn?: ShuffleFn;
}

export interface BuildHomeFeedResult<T> {
  mode: HomeFeedMode;
  items: Array<T & { source: RecommendationSourceTag }>;
}

export interface BuildWatchFeedParams<
  T extends { videoId: string; source?: RecommendationSourceTag },
> {
  homeVideos: readonly T[];
  channelTrendingVideos: readonly T[];
  currentVideoId: string;
  maxTotal?: number;
  shuffleFn?: ShuffleFn;
}

@Injectable()
export class RecommendationMixerService {
  /**
   * Returns a new Fisher-Yates shuffled copy of the input array.
   */
  fisherYatesShuffle<T>(
    items: readonly T[],
    randomFn: () => number = Math.random,
  ): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(randomFn() * (i + 1));
      const temp = result[i];
      result[i] = result[j];
      result[j] = temp;
    }
    return result;
  }

  deduplicateByVideoId<T extends { videoId: string }>(
    items: readonly T[],
  ): T[] {
    const seen = new Set<string>();
    const deduped: T[] = [];
    for (const item of items) {
      if (!item.videoId || seen.has(item.videoId)) {
        continue;
      }
      seen.add(item.videoId);
      deduped.push(item);
    }
    return deduped;
  }

  buildHomeFeed<T extends { videoId: string }>(
    params: BuildHomeFeedParams<T>,
  ): BuildHomeFeedResult<T> {
    const limit = Math.max(0, params.limit ?? HOME_FEED_LIMIT);
    const shuffle: ShuffleFn =
      params.shuffleFn ?? ((items) => this.fisherYatesShuffle(items));
    const isAuthenticated =
      params.isAuthenticated ?? params.subscriptionVideos !== undefined;

    const dedupedTrending = this.deduplicateByVideoId(params.trendingVideos);

    if (!isAuthenticated) {
      return {
        mode: HomeFeedMode.GUEST_TRENDING_7D,
        items: dedupedTrending.slice(0, limit).map((item) => ({
          ...item,
          source: RecommendationSourceTag.TRENDING_7D,
        })),
      };
    }

    const dedupedSubs = this.deduplicateByVideoId(
      params.subscriptionVideos ?? [],
    );

    if (dedupedSubs.length >= limit) {
      return {
        mode: HomeFeedMode.SUBSCRIPTIONS_ONLY,
        items: dedupedSubs.slice(0, limit).map((item) => ({
          ...item,
          source: RecommendationSourceTag.SUBSCRIPTION,
        })),
      };
    }

    const subVideoIds = new Set(dedupedSubs.map((item) => item.videoId));
    const availableTrending = dedupedTrending.filter(
      (item) => !subVideoIds.has(item.videoId),
    );
    const needed = Math.max(0, limit - dedupedSubs.length);

    const subItems = dedupedSubs.map((item) => ({
      ...item,
      source: RecommendationSourceTag.SUBSCRIPTION,
    }));
    const trendingFill = shuffle(availableTrending)
      .slice(0, needed)
      .map((item) => ({
        ...item,
        source: RecommendationSourceTag.TRENDING_7D,
      }));

    return {
      mode: HomeFeedMode.SUBSCRIPTIONS_MIXED_TRENDING_7D,
      items: shuffle([...subItems, ...trendingFill]).slice(0, limit),
    };
  }

  buildWatchFeed<
    T extends { videoId: string; source?: RecommendationSourceTag },
  >(params: BuildWatchFeedParams<T>): Array<T & { source: RecommendationSourceTag }> {
    const maxTotal = Math.max(0, params.maxTotal ?? WATCH_RECOMMENDATION_MAX);
    const shuffle: ShuffleFn =
      params.shuffleFn ?? ((items) => this.fisherYatesShuffle(items));

    const dedupMap = new Map<
      string,
      T & { source: RecommendationSourceTag }
    >();

    let channelCount = 0;
    for (const item of params.channelTrendingVideos) {
      if (!item.videoId || item.videoId === params.currentVideoId) {
        continue;
      }
      if (dedupMap.has(item.videoId)) {
        continue;
      }
      if (channelCount >= CHANNEL_TRENDING_LIMIT) {
        break;
      }
      dedupMap.set(item.videoId, {
        ...item,
        source: RecommendationSourceTag.CHANNEL_TRENDING_7D,
      });
      channelCount += 1;
    }

    let homeCount = 0;
    for (const item of params.homeVideos) {
      if (!item.videoId || item.videoId === params.currentVideoId) {
        continue;
      }
      if (homeCount >= HOME_FEED_LIMIT) {
        break;
      }
      homeCount += 1;
      if (dedupMap.has(item.videoId)) {
        continue;
      }
      dedupMap.set(item.videoId, {
        ...item,
        source: item.source ?? RecommendationSourceTag.TRENDING_7D,
      });
    }

    return shuffle(Array.from(dedupMap.values())).slice(0, maxTotal);
  }
}

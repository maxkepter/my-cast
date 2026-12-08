import { describe, expect, it } from 'vitest';
import {
  HomeFeedMode,
  RecommendationSourceTag,
} from '../enums/recommendation.enum';
import { RecommendationMixerService } from './recommendation-mixer.service';

interface TestVideoItem {
  videoId: string;
  title: string;
  source?: RecommendationSourceTag;
}

const makeItems = (prefix: string, count: number): TestVideoItem[] =>
  Array.from({ length: count }, (_, idx) => ({
    videoId: `${prefix}-${idx + 1}`,
    title: `${prefix} #${idx + 1}`,
  }));

const reverseShuffle = <T>(items: readonly T[]): T[] => [...items].reverse();
const identityShuffle = <T>(items: readonly T[]): T[] => [...items];

describe('RecommendationMixerService', () => {
  const mixer = new RecommendationMixerService();

  describe('fisherYatesShuffle', () => {
    it('returns a shuffled copy without mutating the input array', () => {
      const input = [1, 2, 3, 4, 5];
      const output = mixer.fisherYatesShuffle(input, () => 0);

      expect(input).toEqual([1, 2, 3, 4, 5]);
      expect(output).toHaveLength(5);
      expect(new Set(output)).toEqual(new Set(input));
      expect(output).toEqual([2, 3, 4, 5, 1]);
    });
  });

  describe('buildHomeFeed', () => {
    it('returns up to 30 ordered trending videos for guest viewers', () => {
      const trending = makeItems('trend', 35);

      const result = mixer.buildHomeFeed({
        isAuthenticated: false,
        trendingVideos: trending,
      });

      expect(result.mode).toBe(HomeFeedMode.GUEST_TRENDING_7D);
      expect(result.items).toHaveLength(30);
      expect(result.items.map((v) => v.videoId)).toEqual(
        trending.slice(0, 30).map((v) => v.videoId),
      );
      expect(
        result.items.every(
          (v) => v.source === RecommendationSourceTag.TRENDING_7D,
        ),
      ).toBe(true);
    });

    it('returns 30 latest subscription videos without mixing when subscriptions >= 30', () => {
      const subs = makeItems('sub', 32);
      const trending = makeItems('trend', 30);

      const result = mixer.buildHomeFeed({
        isAuthenticated: true,
        subscriptionVideos: subs,
        trendingVideos: trending,
      });

      expect(result.mode).toBe(HomeFeedMode.SUBSCRIPTIONS_ONLY);
      expect(result.items).toHaveLength(30);
      expect(result.items.map((v) => v.videoId)).toEqual(
        subs.slice(0, 30).map((v) => v.videoId),
      );
      expect(
        result.items.every(
          (v) => v.source === RecommendationSourceTag.SUBSCRIPTION,
        ),
      ).toBe(true);
    });

    it('mixes subscription videos with non-overlapping trending videos and caps at 30 when subscriptions < 30', () => {
      const subs = makeItems('sub', 10);
      const trending = [
        { videoId: 'sub-1', title: 'duplicate with sub' },
        ...makeItems('trend', 30),
      ];

      const result = mixer.buildHomeFeed({
        isAuthenticated: true,
        subscriptionVideos: subs,
        trendingVideos: trending,
        shuffleFn: reverseShuffle,
      });

      expect(result.mode).toBe(HomeFeedMode.SUBSCRIPTIONS_MIXED_TRENDING_7D);
      expect(result.items).toHaveLength(30);

      const uniqueIds = new Set(result.items.map((v) => v.videoId));
      expect(uniqueIds.size).toBe(30);

      const subCount = result.items.filter(
        (v) => v.source === RecommendationSourceTag.SUBSCRIPTION,
      ).length;
      const trendingCount = result.items.filter(
        (v) => v.source === RecommendationSourceTag.TRENDING_7D,
      ).length;
      expect(subCount).toBe(10);
      expect(trendingCount).toBe(20);
    });

    it('uses SUBSCRIPTIONS_MIXED_TRENDING_7D when authenticated user has 0 subscription videos', () => {
      const trending = makeItems('trend', 30);

      const result = mixer.buildHomeFeed({
        isAuthenticated: true,
        subscriptionVideos: [],
        trendingVideos: trending,
        shuffleFn: reverseShuffle,
      });

      expect(result.mode).toBe(HomeFeedMode.SUBSCRIPTIONS_MIXED_TRENDING_7D);
      expect(result.items).toHaveLength(30);
      expect(result.items[0].videoId).toBe('trend-1');
    });
  });

  describe('buildWatchFeed', () => {
    it('mixes home and channel trending videos, excludes currentVideoId, deduplicates prioritizing CHANNEL_TRENDING_7D, and caps at 40', () => {
      const currentVideoId = 'current-video-id';
      const homeVideos: TestVideoItem[] = [
        {
          videoId: currentVideoId,
          title: 'Current in home',
          source: RecommendationSourceTag.TRENDING_7D,
        },
        {
          videoId: 'overlap-1',
          title: 'Overlap from home',
          source: RecommendationSourceTag.SUBSCRIPTION,
        },
        ...makeItems('home', 30).map((v) => ({
          ...v,
          source: RecommendationSourceTag.TRENDING_7D,
        })),
      ];
      const channelTrendingVideos: TestVideoItem[] = [
        { videoId: currentVideoId, title: 'Current in channel' },
        { videoId: 'overlap-1', title: 'Overlap from channel' },
        ...makeItems('chan', 25),
      ];

      const result = mixer.buildWatchFeed({
        homeVideos,
        channelTrendingVideos,
        currentVideoId,
        shuffleFn: identityShuffle,
      });

      expect(result).toHaveLength(40);
      expect(result.some((v) => v.videoId === currentVideoId)).toBe(false);

      const uniqueIds = new Set(result.map((v) => v.videoId));
      expect(uniqueIds.size).toBe(40);

      const overlapItem = result.find((v) => v.videoId === 'overlap-1');
      expect(overlapItem?.source).toBe(
        RecommendationSourceTag.CHANNEL_TRENDING_7D,
      );
    });

    it('returns all unique non-current videos when total is under 40', () => {
      const result = mixer.buildWatchFeed({
        homeVideos: makeItems('home', 5).map((v) => ({
          ...v,
          source: RecommendationSourceTag.TRENDING_7D,
        })),
        channelTrendingVideos: makeItems('chan', 3),
        currentVideoId: 'home-2',
        shuffleFn: reverseShuffle,
      });

      expect(result).toHaveLength(7);
      expect(result.some((v) => v.videoId === 'home-2')).toBe(false);
    });
  });
});

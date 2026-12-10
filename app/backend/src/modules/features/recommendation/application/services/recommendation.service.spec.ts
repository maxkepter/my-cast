import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CacheService,
  MockCacheService,
} from '../../../../core/cache/application/interface/cache-service.interface';
import { ChannelQueryContract } from '../../../channel/contracts/channel-query.contract';
import { MockChannelQueryContract } from '../../../channel/contracts/mock/channel-query.contract.mock';
import {
  RecommendedVideoCandidateRes,
  VideoQueryContract,
} from '../../../video/contracts/video-query.contract';
import { MockVideoQueryContract } from '../../../video/contracts/mock/video-query.contract.mock';
import {
  RECOMMENDATION_GLOBAL_TRENDING_CACHE_KEY,
  TRENDING_CACHE_TTL_SECONDS,
  buildChannelTrendingCacheKey,
} from '../../domain/constants/recommendation.constants';
import {
  HomeFeedMode,
  RecommendationSourceTag,
} from '../../domain/enums/recommendation.enum';
import { RecommendationMixerService } from '../../domain/services/recommendation-mixer.service';
import { RecommendationService } from './recommendation.service';

describe('RecommendationService', () => {
  let service: RecommendationService;
  let videoQuery: VideoQueryContract;
  let channelQuery: ChannelQueryContract;
  let cache: CacheService;
  let mixer: RecommendationMixerService;

  beforeEach(() => {
    videoQuery = { ...MockVideoQueryContract };
    channelQuery = { ...MockChannelQueryContract };
    cache = { ...MockCacheService };
    mixer = new RecommendationMixerService();
    service = new RecommendationService(videoQuery, channelQuery, cache, mixer);
  });

  describe('getHomeRecommendations', () => {
    it('returns top 30 trending 7d videos and empty recentHistory for guest', async () => {
      const getTrendingSpy = vi.spyOn(videoQuery, 'getTrendingVideosLast7Days');
      const cacheSetSpy = vi.spyOn(cache, 'set');

      const result = await service.getHomeRecommendations(null);

      expect(result.isAuthenticated).toBe(false);
      expect(result.feedMode).toBe(HomeFeedMode.GUEST_TRENDING_7D);
      expect(result.feed).toHaveLength(30);
      expect(result.recentHistory).toEqual([]);
      expect(getTrendingSpy).toHaveBeenCalledWith({ limit: 30 });
      expect(cacheSetSpy).toHaveBeenCalledWith(
        RECOMMENDATION_GLOBAL_TRENDING_CACHE_KEY,
        expect.any(Array),
        TRENDING_CACHE_TTL_SECONDS,
      );
      expect(result.feed[0].channel).not.toBeNull();
      expect(result.feed[0].source).toBe(RecommendationSourceTag.TRENDING_7D);
    });

    it('uses cached global trending candidates and handles serialized ISO dates', async () => {
      const cachedRaw = (
        await MockVideoQueryContract.getTrendingVideosLast7Days({ limit: 5 })
      ).map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
      }));
      vi.spyOn(cache, 'get').mockResolvedValue(cachedRaw);
      const getTrendingSpy = vi.spyOn(videoQuery, 'getTrendingVideosLast7Days');

      const result = await service.getHomeRecommendations(undefined);

      expect(getTrendingSpy).not.toHaveBeenCalled();
      expect(result.feed).toHaveLength(5);
      expect(typeof result.feed[0].createdAt).toBe('string');
    });

    it('returns SUBSCRIPTIONS_ONLY and up to 10 recentHistory when logged-in user has 30 subscription videos', async () => {
      const channelsBatchSpy = vi.spyOn(channelQuery, 'getChannelsByOwnerIds');

      const result = await service.getHomeRecommendations('user-uuid-1');

      expect(result.isAuthenticated).toBe(true);
      expect(result.feedMode).toBe(HomeFeedMode.SUBSCRIPTIONS_ONLY);
      expect(result.feed).toHaveLength(30);
      expect(result.recentHistory).toHaveLength(10);
      expect(
        result.recentHistory.every(
          (item) => item.source === RecommendationSourceTag.WATCH_HISTORY,
        ),
      ).toBe(true);
      expect(channelsBatchSpy).toHaveBeenCalledTimes(1);
    });

    it('mixes trending videos when logged-in user has fewer than 30 subscription videos', async () => {
      vi.spyOn(channelQuery, 'getSubscribedOwnerIds').mockResolvedValue([
        'creator-uuid-1',
      ]);

      const result = await service.getHomeRecommendations('user-uuid-1');

      expect(result.isAuthenticated).toBe(true);
      expect(result.feedMode).toBe(
        HomeFeedMode.SUBSCRIPTIONS_MIXED_TRENDING_7D,
      );
      expect(result.feed).toHaveLength(30);

      const uniqueIds = new Set(result.feed.map((item) => item.videoId));
      expect(uniqueIds.size).toBe(30);

      const subCount = result.feed.filter(
        (item) => item.source === RecommendationSourceTag.SUBSCRIPTION,
      ).length;
      expect(subCount).toBe(15);
    });

    it('returns empty recentHistory and skips getLatestVideosByAuthors when user has no subscriptions and no history', async () => {
      const latestSpy = vi.spyOn(videoQuery, 'getLatestVideosByAuthors');
      vi.spyOn(channelQuery, 'getSubscribedOwnerIds').mockResolvedValue([]);
      vi.spyOn(videoQuery, 'getRecentWatchHistoryVideos').mockResolvedValue([]);

      const result = await service.getHomeRecommendations('no-sub-user');

      expect(latestSpy).not.toHaveBeenCalled();
      expect(result.feedMode).toBe(
        HomeFeedMode.SUBSCRIPTIONS_MIXED_TRENDING_7D,
      );
      expect(result.feed).toHaveLength(30);
      expect(result.recentHistory).toEqual([]);
    });

    it('filters out videos whose channel is inactive or missing', async () => {
      vi.spyOn(channelQuery, 'getChannelsByOwnerIds').mockResolvedValue([
        {
          channelId: 'channel-uuid-1',
          ownerId: 'creator-uuid-1',
          name: 'Active Channel',
          handle: '@active',
          avatarUrl: '',
          isActive: true,
        },
        {
          channelId: 'channel-uuid-2',
          ownerId: 'creator-uuid-2',
          name: 'Suspended Channel',
          handle: '@suspended',
          avatarUrl: '',
          isActive: false,
        },
      ]);

      const result = await service.getHomeRecommendations(null);

      expect(result.feed).toHaveLength(25);
      expect(
        result.feed.every((item) => item.authorId === 'creator-uuid-1'),
      ).toBe(true);
    });
  });

  describe('getWatchRecommendations', () => {
    it('throws NotFoundException when video does not exist or is inactive', async () => {
      vi.spyOn(videoQuery, 'getVideoBasicInfo').mockResolvedValue(null);

      await expect(
        service.getWatchRecommendations('missing-video-id', null),
      ).rejects.toThrow(NotFoundException);

      vi.spyOn(videoQuery, 'getVideoBasicInfo').mockResolvedValue({
        videoId: 'inactive-id',
        authorId: 'creator-uuid-1',
        isCommentsAllowed: false,
        isActive: false,
      });

      await expect(
        service.getWatchRecommendations('inactive-id', null),
      ).rejects.toThrow(NotFoundException);
    });

    it('fetches up to 21 channel trending videos, caches them, excludes currentVideoId, and caps merged feed at 40', async () => {
      const currentVideoId = 'trending-video-1';
      const getTrendingSpy = vi.spyOn(videoQuery, 'getTrendingVideosLast7Days');
      const cacheSetSpy = vi.spyOn(cache, 'set');

      const result = await service.getWatchRecommendations(
        currentVideoId,
        'user-uuid-1',
      );

      expect(result.currentVideoId).toBe(currentVideoId);
      expect(result.channelOwnerId).toBe('creator-uuid-1');
      expect(result.total).toBe(result.items.length);
      expect(result.items.length).toBeLessThanOrEqual(40);
      expect(result.items.some((v) => v.videoId === currentVideoId)).toBe(
        false,
      );

      const uniqueIds = new Set(result.items.map((v) => v.videoId));
      expect(uniqueIds.size).toBe(result.items.length);

      expect(getTrendingSpy).toHaveBeenCalledWith({
        limit: 21,
        authorId: 'creator-uuid-1',
      });
      expect(cacheSetSpy).toHaveBeenCalledWith(
        buildChannelTrendingCacheKey('creator-uuid-1'),
        expect.any(Array),
        TRENDING_CACHE_TTL_SECONDS,
      );
    });

    it('degrades gracefully when Redis cache throws errors', async () => {
      vi.spyOn(cache, 'get').mockRejectedValue(new Error('Redis down'));
      vi.spyOn(cache, 'set').mockRejectedValue(new Error('Redis down'));

      const home = await service.getHomeRecommendations(null);
      expect(home.feed).toHaveLength(30);

      const watch = await service.getWatchRecommendations(
        'trending-video-1',
        null,
      );
      expect(watch.items.length).toBeGreaterThan(0);
      expect(watch.items.length).toBeLessThanOrEqual(40);
    });

    it('uses cached channel trending list and still excludes currentVideoId up to 20 items', async () => {
      const currentVideoId = 'chan-vid-2';
      const cachedChannelVideos: RecommendedVideoCandidateRes[] = Array.from(
        { length: 21 },
        (_, idx) => ({
          videoId: `chan-vid-${idx + 1}`,
          authorId: 'creator-uuid-1',
          title: `Channel Video ${idx + 1}`,
          description: 'Desc',
          thumbnailUrl: 'https://cdn.mycast.local/thumb.jpg',
          views: 100,
          views7d: 50,
          likesCount: 5,
          sharesCount: 1,
          durationSeconds: 120,
          createdAt: new Date(Date.UTC(2026, 11, 1)),
        }),
      );

      vi.spyOn(cache, 'get').mockImplementation(async (key: string) => {
        if (key === buildChannelTrendingCacheKey('creator-uuid-1')) {
          return cachedChannelVideos as any;
        }
        return null;
      });
      const getTrendingSpy = vi.spyOn(videoQuery, 'getTrendingVideosLast7Days');

      const result = await service.getWatchRecommendations(
        currentVideoId,
        null,
      );

      expect(getTrendingSpy).toHaveBeenCalledTimes(1); // Only global trending
      expect(result.items.some((v) => v.videoId === currentVideoId)).toBe(
        false,
      );
      const channelItems = result.items.filter(
        (v) => v.source === RecommendationSourceTag.CHANNEL_TRENDING_7D,
      );
      expect(channelItems.length).toBeLessThanOrEqual(20);
    });
  });
});

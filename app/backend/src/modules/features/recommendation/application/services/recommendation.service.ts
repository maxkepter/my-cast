import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  CACHE_SERVICE,
  CacheService,
} from '../../../../core/cache/application/interface/cache-service.interface';
import {
  CHANNEL_QUERY_CONTRACT,
  ChannelQueryContract,
} from '../../../channel/contracts/channel-query.contract';
import {
  RecommendedVideoCandidate,
  VIDEO_QUERY_CONTRACT,
  VideoQueryContract,
} from '../../../video/contracts/video-query.contract';
import { RecommendationContract } from '../../contracts/recommendation.contract';
import {
  buildChannelTrendingCacheKey,
  CHANNEL_TRENDING_FETCH_LIMIT,
  CHANNEL_TRENDING_LIMIT,
  HOME_FEED_LIMIT,
  HOME_RECENT_HISTORY_LIMIT,
  RECOMMENDATION_GLOBAL_TRENDING_CACHE_KEY,
  TRENDING_CACHE_TTL_SECONDS,
  WATCH_RECOMMENDATION_MAX,
} from '../../domain/constants/recommendation.constants';
import { RecommendationSourceTag } from '../../domain/enums/recommendation.enum';
import { RecommendationMixerService } from '../../domain/services/recommendation-mixer.service';
import {
  HomeRecommendationRes,
  RecommendedChannelRes,
  RecommendedVideoItemRes,
  WatchRecommendationRes,
} from '../../dtos/res.dto';
import { RecommendationUseCase } from '../usecases/get-recommendations.usecase';

@Injectable()
export class RecommendationService
  implements RecommendationUseCase, RecommendationContract
{
  private readonly logger = new Logger(RecommendationService.name);

  constructor(
    @Inject(VIDEO_QUERY_CONTRACT)
    private readonly videoQuery: VideoQueryContract,
    @Inject(CHANNEL_QUERY_CONTRACT)
    private readonly channelQuery: ChannelQueryContract,
    @Inject(CACHE_SERVICE)
    private readonly cache: CacheService,
    private readonly mixer: RecommendationMixerService,
  ) {}

  async getHomeRecommendations(
    viewerId?: string | null,
  ): Promise<HomeRecommendationRes> {
    if (!viewerId) {
      const trendingCandidates = await this.getCachedGlobalTrending7d();
      const channelMap = await this.fetchActiveChannelsMap([
        trendingCandidates,
      ]);
      const trendingItems = this.mapCandidatesWithChannels(
        trendingCandidates,
        channelMap,
        RecommendationSourceTag.TRENDING_7D,
      );
      const mixed = this.mixer.buildHomeFeed({
        isAuthenticated: false,
        trendingVideos: trendingItems,
        limit: HOME_FEED_LIMIT,
      });

      return HomeRecommendationRes.of({
        isAuthenticated: false,
        feedMode: mixed.mode,
        feed: mixed.items,
        recentHistory: [],
      });
    }

    const [subscribedOwnerIds, historyCandidates, trendingCandidates] =
      await Promise.all([
        this.channelQuery.getSubscribedOwnerIds(viewerId),
        this.videoQuery.getRecentWatchHistoryVideos({
          userId: viewerId,
          limit: HOME_RECENT_HISTORY_LIMIT,
        }),
        this.getCachedGlobalTrending7d(),
      ]);

    const subscriptionCandidates =
      subscribedOwnerIds.length > 0
        ? await this.videoQuery.getLatestVideosByAuthors({
            authorIds: subscribedOwnerIds,
            limit: HOME_FEED_LIMIT,
          })
        : [];

    const channelMap = await this.fetchActiveChannelsMap([
      subscriptionCandidates,
      trendingCandidates,
      historyCandidates,
    ]);

    const subscriptionItems = this.mapCandidatesWithChannels(
      subscriptionCandidates,
      channelMap,
      RecommendationSourceTag.SUBSCRIPTION,
    );
    const trendingItems = this.mapCandidatesWithChannels(
      trendingCandidates,
      channelMap,
      RecommendationSourceTag.TRENDING_7D,
    );
    const recentHistory = this.mapCandidatesWithChannels(
      historyCandidates,
      channelMap,
      RecommendationSourceTag.WATCH_HISTORY,
    ).slice(0, HOME_RECENT_HISTORY_LIMIT);

    const mixed = this.mixer.buildHomeFeed({
      isAuthenticated: true,
      subscriptionVideos: subscriptionItems,
      trendingVideos: trendingItems,
      limit: HOME_FEED_LIMIT,
    });

    return HomeRecommendationRes.of({
      isAuthenticated: true,
      feedMode: mixed.mode,
      feed: mixed.items,
      recentHistory,
    });
  }

  async getWatchRecommendations(
    videoId: string,
    viewerId?: string | null,
  ): Promise<WatchRecommendationRes> {
    const basicInfo = await this.videoQuery.getVideoBasicInfo(videoId);
    if (!basicInfo || !basicInfo.isActive) {
      throw new NotFoundException('Video not found');
    }

    const [home, channelCandidates] = await Promise.all([
      this.getHomeRecommendations(viewerId),
      this.getCachedChannelTrending7d(basicInfo.authorId, videoId),
    ]);

    const channelMap = await this.fetchActiveChannelsMap([channelCandidates]);
    const channelTrendingItems = this.mapCandidatesWithChannels(
      channelCandidates,
      channelMap,
      RecommendationSourceTag.CHANNEL_TRENDING_7D,
    );

    const items = this.mixer.buildWatchFeed({
      homeVideos: home.feed,
      channelTrendingVideos: channelTrendingItems,
      currentVideoId: videoId,
      maxTotal: WATCH_RECOMMENDATION_MAX,
    });

    return WatchRecommendationRes.of({
      currentVideoId: videoId,
      channelOwnerId: basicInfo.authorId,
      total: items.length,
      items,
    });
  }

  private async getCachedGlobalTrending7d(): Promise<
    RecommendedVideoCandidate[]
  > {
    const cached = await this.readTrendingCache(
      RECOMMENDATION_GLOBAL_TRENDING_CACHE_KEY,
    );
    if (cached) {
      return cached;
    }

    const candidates = await this.videoQuery.getTrendingVideosLast7Days({
      limit: HOME_FEED_LIMIT,
    });
    await this.writeTrendingCache(
      RECOMMENDATION_GLOBAL_TRENDING_CACHE_KEY,
      candidates,
    );
    return candidates;
  }

  private async getCachedChannelTrending7d(
    authorId: string,
    excludeVideoId: string,
  ): Promise<RecommendedVideoCandidate[]> {
    const cacheKey = buildChannelTrendingCacheKey(authorId);
    let candidates = await this.readTrendingCache(cacheKey);

    if (!candidates) {
      candidates = await this.videoQuery.getTrendingVideosLast7Days({
        limit: CHANNEL_TRENDING_FETCH_LIMIT,
        authorId,
      });
      await this.writeTrendingCache(cacheKey, candidates);
    }

    return candidates
      .filter((candidate) => candidate.videoId !== excludeVideoId)
      .slice(0, CHANNEL_TRENDING_LIMIT);
  }

  private async readTrendingCache(
    key: string,
  ): Promise<RecommendedVideoCandidate[] | null> {
    try {
      const cached = await this.cache.get<RecommendedVideoCandidate[]>(key);
      return Array.isArray(cached) ? cached : null;
    } catch (error) {
      this.logger.warn(
        `Recommendation cache read error for key=${key}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async writeTrendingCache(
    key: string,
    candidates: RecommendedVideoCandidate[],
  ): Promise<void> {
    try {
      await this.cache.set(key, candidates, TRENDING_CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(
        `Recommendation cache write error for key=${key}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async fetchActiveChannelsMap(
    candidateLists: RecommendedVideoCandidate[][],
  ): Promise<Map<string, RecommendedChannelRes>> {
    const ownerIds = Array.from(
      new Set(
        candidateLists
          .flat()
          .map((candidate) => candidate.authorId)
          .filter(Boolean),
      ),
    );

    if (ownerIds.length === 0) {
      return new Map();
    }

    const channels = await this.channelQuery.getChannelsByOwnerIds(ownerIds);
    const channelMap = new Map<string, RecommendedChannelRes>();

    for (const channel of channels) {
      if (!channel.isActive) {
        continue;
      }
      channelMap.set(
        channel.ownerId,
        RecommendedChannelRes.of({
          channelId: channel.channelId,
          ownerId: channel.ownerId,
          name: channel.name,
          handle: channel.handle,
          avatarUrl: channel.avatarUrl,
        }),
      );
    }

    return channelMap;
  }

  private mapCandidatesWithChannels(
    candidates: RecommendedVideoCandidate[],
    channelMap: Map<string, RecommendedChannelRes>,
    source: RecommendationSourceTag,
  ): RecommendedVideoItemRes[] {
    const items: RecommendedVideoItemRes[] = [];

    for (const candidate of candidates) {
      const channel = channelMap.get(candidate.authorId);
      if (!channel) {
        continue;
      }

      items.push(
        RecommendedVideoItemRes.of({
          videoId: candidate.videoId,
          authorId: candidate.authorId,
          title: candidate.title,
          description: candidate.description,
          thumbnail: candidate.thumbnailUrl,
          views: candidate.views,
          views7d: candidate.views7d,
          likesCount: candidate.likesCount,
          sharesCount: candidate.sharesCount,
          durationSeconds: candidate.durationSeconds,
          createdAt: this.toIsoString(candidate.createdAt),
          watchedAt:
            candidate.watchedAt === undefined
              ? undefined
              : candidate.watchedAt === null
                ? null
                : this.toIsoString(candidate.watchedAt),
          source,
          channel,
        }),
      );
    }

    return items;
  }

  private toIsoString(value: Date | string): string {
    if (value instanceof Date) {
      return value.toISOString();
    }
    return String(value);
  }
}

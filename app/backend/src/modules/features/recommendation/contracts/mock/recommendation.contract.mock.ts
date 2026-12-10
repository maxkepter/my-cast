import {
  HomeFeedMode,
  RecommendationSourceTag,
} from '../../domain/enums/recommendation.enum';
import {
  HomeRecommendationRes,
  RecommendedChannelRes,
  RecommendedVideoItemRes,
  WatchRecommendationRes,
} from '../../dtos/res.dto';
import { RecommendationContract } from '../recommendation.contract';

const mockChannel = RecommendedChannelRes.of({
  channelId: 'channel-uuid-1',
  ownerId: 'creator-uuid-1',
  name: 'Creator One',
  handle: '@creator-one',
  avatarUrl: 'https://cdn.mycast.local/avatars/creator-1.jpg',
});

const buildMockVideoItem = (
  videoId: string,
  source: RecommendationSourceTag,
  watchedAt?: string | null,
): RecommendedVideoItemRes =>
  RecommendedVideoItemRes.of({
    videoId,
    authorId: mockChannel.ownerId,
    title: `Recommended Video (${videoId})`,
    description: `Mock recommendation description for ${videoId}`,
    thumbnail: `https://cdn.mycast.local/thumbnails/${videoId}.jpg`,
    views: 1500,
    views7d: 450,
    likesCount: 120,
    sharesCount: 18,
    durationSeconds: 240,
    createdAt: '2026-12-01T12:00:00.000Z',
    watchedAt,
    source,
    channel: mockChannel,
  });

export const MockRecommendationContract: RecommendationContract = {
  getHomeRecommendations: async (
    viewerId?: string | null,
  ): Promise<HomeRecommendationRes> => {
    const isAuthenticated = Boolean(viewerId);
    return HomeRecommendationRes.of({
      isAuthenticated,
      feedMode: isAuthenticated
        ? HomeFeedMode.SUBSCRIPTIONS_MIXED_TRENDING_7D
        : HomeFeedMode.GUEST_TRENDING_7D,
      feed: [
        buildMockVideoItem(
          'rec-home-video-1',
          isAuthenticated
            ? RecommendationSourceTag.SUBSCRIPTION
            : RecommendationSourceTag.TRENDING_7D,
        ),
      ],
      recentHistory: isAuthenticated
        ? [
            buildMockVideoItem(
              'rec-history-video-1',
              RecommendationSourceTag.WATCH_HISTORY,
              '2026-12-08T18:00:00.000Z',
            ),
          ]
        : [],
    });
  },
  getWatchRecommendations: async (
    videoId: string,
  ): Promise<WatchRecommendationRes> => {
    const items = [
      buildMockVideoItem(
        'rec-watch-video-1',
        RecommendationSourceTag.CHANNEL_TRENDING_7D,
      ),
    ];
    return WatchRecommendationRes.of({
      currentVideoId: videoId,
      channelOwnerId: mockChannel.ownerId,
      total: items.length,
      items,
    });
  },
};

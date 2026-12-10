import { validate } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecommendationService } from '../../application/services/recommendation.service';
import { HomeFeedMode } from '../../domain/enums/recommendation.enum';
import { WatchRecommendationParamReq } from '../../dtos/req.dto';
import {
  HomeRecommendationRes,
  WatchRecommendationRes,
} from '../../dtos/res.dto';
import { RecommendationController } from './recommendation.controller';

describe('RecommendationController', () => {
  let controller: RecommendationController;
  let recommendationService: {
    getHomeRecommendations: ReturnType<typeof vi.fn>;
    getWatchRecommendations: ReturnType<typeof vi.fn>;
  };

  const viewerId = '11111111-1111-4111-8111-111111111111';
  const videoId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    recommendationService = {
      getHomeRecommendations: vi.fn(),
      getWatchRecommendations: vi.fn(),
    };
    controller = new RecommendationController(
      recommendationService as unknown as RecommendationService,
    );
  });

  it('delegates getHomeRecommendations with null for guest', async () => {
    const mockRes = HomeRecommendationRes.of({
      isAuthenticated: false,
      feedMode: HomeFeedMode.GUEST_TRENDING_7D,
      feed: [],
      recentHistory: [],
    });
    recommendationService.getHomeRecommendations.mockResolvedValue(mockRes);

    const res = await controller.getHomeRecommendations(undefined);

    expect(recommendationService.getHomeRecommendations).toHaveBeenCalledWith(
      null,
    );
    expect(res).toBe(mockRes);
  });

  it('delegates getHomeRecommendations with viewerId for authenticated user', async () => {
    const mockRes = HomeRecommendationRes.of({
      isAuthenticated: true,
      feedMode: HomeFeedMode.SUBSCRIPTIONS_ONLY,
      feed: [],
      recentHistory: [],
    });
    recommendationService.getHomeRecommendations.mockResolvedValue(mockRes);

    const res = await controller.getHomeRecommendations(viewerId);

    expect(recommendationService.getHomeRecommendations).toHaveBeenCalledWith(
      viewerId,
    );
    expect(res).toBe(mockRes);
  });

  it('delegates getWatchRecommendations with videoId and optional viewerId', async () => {
    const mockRes = WatchRecommendationRes.of({
      currentVideoId: videoId,
      channelOwnerId: viewerId,
      total: 0,
      items: [],
    });
    recommendationService.getWatchRecommendations.mockResolvedValue(mockRes);

    const guestRes = await controller.getWatchRecommendations(
      { videoId },
      undefined,
    );
    expect(recommendationService.getWatchRecommendations).toHaveBeenCalledWith(
      videoId,
      null,
    );
    expect(guestRes).toBe(mockRes);

    const authRes = await controller.getWatchRecommendations(
      { videoId },
      viewerId,
    );
    expect(recommendationService.getWatchRecommendations).toHaveBeenCalledWith(
      videoId,
      viewerId,
    );
    expect(authRes).toBe(mockRes);
  });

  it('validates WatchRecommendationParamReq videoId as UUID', async () => {
    const validDto = new WatchRecommendationParamReq();
    validDto.videoId = videoId;
    expect(await validate(validDto)).toHaveLength(0);

    const invalidDto = new WatchRecommendationParamReq();
    invalidDto.videoId = 'not-a-uuid';
    const errors = await validate(invalidDto);
    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe('videoId');
  });
});

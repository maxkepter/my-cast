import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  OptionalJwtGuard,
} from '../../../auth/contracts/auth.contract';
import { RecommendationService } from '../../application/services/recommendation.service';
import { WatchRecommendationParamReq } from '../../dtos/req.dto';
import {
  HomeRecommendationRes,
  WatchRecommendationRes,
} from '../../dtos/res.dto';

@Controller(['recommendations', 'api/recommendations'])
export class RecommendationController {
  constructor(private readonly recommendationService: RecommendationService) {}

  @Get('home')
  @UseGuards(OptionalJwtGuard)
  async getHomeRecommendations(
    @CurrentUser('userId') viewerId?: string | null,
  ): Promise<HomeRecommendationRes> {
    return this.recommendationService.getHomeRecommendations(viewerId ?? null);
  }

  @Get('watch/:videoId')
  @UseGuards(OptionalJwtGuard)
  async getWatchRecommendations(
    @Param() params: WatchRecommendationParamReq,
    @CurrentUser('userId') viewerId?: string | null,
  ): Promise<WatchRecommendationRes> {
    return this.recommendationService.getWatchRecommendations(
      params.videoId,
      viewerId ?? null,
    );
  }
}

import { HomeRecommendationRes, WatchRecommendationRes } from '../dtos/res.dto';

export const RECOMMENDATION_CONTRACT = Symbol('RECOMMENDATION_CONTRACT');

export interface RecommendationContract {
  getHomeRecommendations(
    viewerId?: string | null,
  ): Promise<HomeRecommendationRes>;
  getWatchRecommendations(
    videoId: string,
    viewerId?: string | null,
  ): Promise<WatchRecommendationRes>;
}

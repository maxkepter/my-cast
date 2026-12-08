import {
  HomeRecommendationRes,
  WatchRecommendationRes,
} from '../../dtos/res.dto';

export interface RecommendationUseCase {
  getHomeRecommendations(
    viewerId?: string | null,
  ): Promise<HomeRecommendationRes>;

  getWatchRecommendations(
    videoId: string,
    viewerId?: string | null,
  ): Promise<WatchRecommendationRes>;
}

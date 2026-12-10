import { VideoLikeRes } from '../../dtos/res.dto';

export interface GetVideoReactionStatusUseCase {
  getReactionStatus(
    videoId: string,
    userId?: string | null,
  ): Promise<VideoLikeRes> | VideoLikeRes;
}

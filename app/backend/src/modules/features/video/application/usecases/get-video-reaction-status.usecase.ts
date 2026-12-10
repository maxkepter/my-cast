import { VideoLikeResDto } from '../../dtos/res.dto';

export interface GetVideoReactionStatusUseCase {
  getReactionStatus(
    videoId: string,
    userId?: string | null,
  ): Promise<VideoLikeResDto> | VideoLikeResDto;
}

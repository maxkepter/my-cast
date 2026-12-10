import { ToggleVideoLikeReqDto } from '../../dtos/req.dto';
import { VideoLikeResDto } from '../../dtos/res.dto';

export interface ToggleVideoLikeUseCase {
  toggleLike(
    userId: string,
    req: ToggleVideoLikeReqDto,
  ): Promise<VideoLikeResDto> | VideoLikeResDto;
}

import { ToggleVideoLikeReq } from '../../dtos/req.dto';
import { VideoLikeRes } from '../../dtos/res.dto';

export interface ToggleVideoLikeUseCase {
  toggleLike(
    userId: string,
    req: ToggleVideoLikeReq,
  ): Promise<VideoLikeRes> | VideoLikeRes;
}

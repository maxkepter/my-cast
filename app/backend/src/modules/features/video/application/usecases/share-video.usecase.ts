import { ShareVideoReqDto } from '../../dtos/req.dto';
import { ShareVideoResDto } from '../../dtos/res.dto';

export interface ShareVideoUseCase {
  shareVideo(
    req: ShareVideoReqDto,
    userId?: string | null,
  ): Promise<ShareVideoResDto> | ShareVideoResDto;
}

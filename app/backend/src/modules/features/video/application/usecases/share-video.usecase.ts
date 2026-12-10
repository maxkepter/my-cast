import { ShareVideoReq } from '../../dtos/req.dto';
import { ShareVideoRes } from '../../dtos/res.dto';

export interface ShareVideoUseCase {
  shareVideo(
    req: ShareVideoReq,
    userId?: string | null,
  ): Promise<ShareVideoRes> | ShareVideoRes;
}

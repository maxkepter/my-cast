import { BlockUserReq } from '../../dtos/req.dto';
import { BlockStatusRes } from '../../dtos/res.dto';

export interface BlockUserUseCase {
  /**
   * Chặn người dùng khác nhằm ngăn tương tác, phản hồi hoặc gửi tin.
   *
   * @param blockerId - ID người yêu cầu chặn.
   * @param dto - Thông tin người bị chặn.
   * @returns BlockStatusRes.
   */
  blockUser(
    blockerId: string,
    dto: BlockUserReq,
  ): Promise<BlockStatusRes> | BlockStatusRes;
}

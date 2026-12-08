import { BlockStatusResDto } from '../../dtos/res.dto';

export interface UnblockUserUseCase {
  /**
   * Bỏ chặn người dùng khác.
   *
   * @param blockerId - ID người yêu cầu bỏ chặn.
   * @param targetUserId - ID người dùng được bỏ chặn.
   * @returns BlockStatusResDto.
   */
  execute(
    blockerId: string,
    targetUserId: string,
  ): Promise<BlockStatusResDto> | BlockStatusResDto;
}

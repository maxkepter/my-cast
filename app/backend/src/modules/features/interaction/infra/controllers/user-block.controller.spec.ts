import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { UserBlockController } from './user-block.controller';
import { UserBlockService } from '../../application/services/user-block.service';
import { BlockUserReq } from '../../dtos/req.dto';
import { BlockStatusRes } from '../../dtos/res.dto';

describe('UserBlockController', () => {
  let controller: UserBlockController;
  let userBlockService: {
    blockUser: ReturnType<typeof vi.fn>;
    unblockUser: ReturnType<typeof vi.fn>;
  };

  const blockerId = '11111111-1111-4111-8111-111111111111';
  const targetUserId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    userBlockService = {
      blockUser: vi.fn(),
      unblockUser: vi.fn(),
    };

    controller = new UserBlockController(
      userBlockService as unknown as UserBlockService,
    );
  });

  it('delegates block request to UserBlockService and returns BlockStatusRes', async () => {
    const dto: BlockUserReq = { targetUserId };
    const expectedRes = BlockStatusRes.of(blockerId, targetUserId, true);
    userBlockService.blockUser.mockResolvedValue(expectedRes);

    const result = await controller.blockUser(blockerId, dto);

    expect(userBlockService.blockUser).toHaveBeenCalledWith(blockerId, dto);
    expect(result).toBe(expectedRes);
    expect(result.isBlocked).toBe(true);
  });

  it('propagates exceptions thrown by UserBlockService', async () => {
    const dto: BlockUserReq = { targetUserId: blockerId };
    userBlockService.blockUser.mockRejectedValue(
      new BadRequestException('You cannot block yourself'),
    );

    await expect(controller.blockUser(blockerId, dto)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('delegates unblockUser request to UserBlockService and returns isBlocked=false (UC-INT-07)', async () => {
    const expectedRes = BlockStatusRes.of(blockerId, targetUserId, false);
    userBlockService.unblockUser.mockResolvedValue(expectedRes);

    const result = await controller.unblockUser(blockerId, targetUserId);

    expect(userBlockService.unblockUser).toHaveBeenCalledWith(
      blockerId,
      targetUserId,
    );
    expect(result).toBe(expectedRes);
    expect(result.isBlocked).toBe(false);
  });
});

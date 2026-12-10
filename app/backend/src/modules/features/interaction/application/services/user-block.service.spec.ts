import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UserBlockService } from './user-block.service';
import { UserBlock } from '../../domain/entities/user-block.entity';
import { UserBlockedEvent } from '../../domain/events/user-blocked.event';
import { UserUnblockedEvent } from '../../domain/events/user-unblocked.event';
import { BlockUserReqDto } from '../../dtos/req.dto';
import { EventStreamServiceContract } from '../../../../core/messaging';

describe('UserBlockService', () => {
  let service: UserBlockService;
  let blockRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
  let eventStreamService: EventStreamServiceContract & {
    publish: ReturnType<typeof vi.fn>;
    publishMany: ReturnType<typeof vi.fn>;
  };
  let userService: {
    getUserById: ReturnType<typeof vi.fn>;
  };

  const blockerId = '11111111-1111-4111-8111-111111111111';
  const targetUserId = '22222222-2222-4222-8222-222222222222';
  const missingUserId = '99999999-9999-4999-8999-999999999999';

  beforeEach(() => {
    blockRepo = {
      findOne: vi.fn(),
      save: vi.fn((entity) => Promise.resolve(entity)),
      remove: vi.fn((entity) => Promise.resolve(entity)),
    };
    const mockOutboxRes = [
      { id: 'outbox-1', eventId: 'evt-1', eventType: 'test.event' },
    ];
    eventStreamService = {
      publish: vi.fn().mockResolvedValue(mockOutboxRes),
      publishMany: vi.fn().mockResolvedValue(mockOutboxRes),
    };
    userService = {
      getUserById: vi.fn().mockImplementation(async (uid: string) => {
        if (uid === missingUserId) {
          throw new NotFoundException('User not found');
        }
        return { userId: uid };
      }),
    };

    service = new UserBlockService(
      blockRepo as any,
      eventStreamService,
      userService as any,
    );
  });

  it('throws BadRequestException when user attempts to block themselves (BR-INT-08)', async () => {
    const dto: BlockUserReqDto = { targetUserId: blockerId };

    await expect(service.blockUser(blockerId, dto)).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.blockUser(blockerId, dto)).rejects.toThrow(
      'You cannot block yourself',
    );
    expect(userService.getUserById).not.toHaveBeenCalled();
    expect(blockRepo.findOne).not.toHaveBeenCalled();
    expect(blockRepo.save).not.toHaveBeenCalled();
    expect(eventStreamService.publish).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when targetUserId does not exist on blockUser (BR-INT-08)', async () => {
    const dto: BlockUserReqDto = { targetUserId: missingUserId };

    await expect(service.blockUser(blockerId, dto)).rejects.toThrow(
      NotFoundException,
    );
    expect(userService.getUserById).toHaveBeenCalledWith(missingUserId);
    expect(blockRepo.save).not.toHaveBeenCalled();
  });

  it('returns idempotent success without saving or publishing when already blocked', async () => {
    const dto: BlockUserReqDto = { targetUserId };
    const existingBlock = UserBlock.create(undefined, blockerId, targetUserId);
    blockRepo.findOne.mockResolvedValue(existingBlock);

    const result = await service.blockUser(blockerId, dto);

    expect(userService.getUserById).toHaveBeenCalledWith(targetUserId);
    expect(blockRepo.findOne).toHaveBeenCalledWith({
      where: {
        blockerId,
        blockedId: targetUserId,
      },
    });
    expect(blockRepo.save).not.toHaveBeenCalled();
    expect(eventStreamService.publish).not.toHaveBeenCalled();
    expect(result.blockerId).toBe(blockerId);
    expect(result.blockedId).toBe(targetUserId);
    expect(result.isBlocked).toBe(true);
  });

  it('creates block record, saves it, and publishes UserBlockedEvent when not yet blocked', async () => {
    const dto: BlockUserReqDto = { targetUserId };
    blockRepo.findOne.mockResolvedValue(null);

    const result = await service.blockUser(blockerId, dto);

    expect(userService.getUserById).toHaveBeenCalledWith(targetUserId);
    expect(blockRepo.save).toHaveBeenCalledTimes(1);
    const savedEntity = blockRepo.save.mock.calls[0][0];
    expect(savedEntity.blockerId).toBe(blockerId);
    expect(savedEntity.blockedId).toBe(targetUserId);

    expect(eventStreamService.publish).toHaveBeenCalledTimes(1);
    const publishedEvent = eventStreamService.publish.mock.calls[0][0];
    expect(publishedEvent).toBeInstanceOf(UserBlockedEvent);
    expect(publishedEvent.blockerId).toBe(blockerId);
    expect(publishedEvent.blockedId).toBe(targetUserId);
    expect(publishedEvent.getEventName()).toBe(UserBlockedEvent.EVENT_NAME);

    expect(result).toEqual({
      blockerId,
      blockedId: targetUserId,
      isBlocked: true,
    });
  });

  describe('unblockUser (UC-INT-07 / BR-INT-08)', () => {
    it('throws BadRequestException when user attempts to unblock themselves', async () => {
      await expect(service.unblockUser(blockerId, blockerId)).rejects.toThrow(
        BadRequestException,
      );
      expect(userService.getUserById).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when targetUserId does not exist', async () => {
      await expect(
        service.unblockUser(blockerId, missingUserId),
      ).rejects.toThrow(NotFoundException);
      expect(userService.getUserById).toHaveBeenCalledWith(missingUserId);
    });

    it('removes block record and publishes UserUnblockedEvent when blocked', async () => {
      const existingBlock = UserBlock.create(
        undefined,
        blockerId,
        targetUserId,
      );
      blockRepo.findOne.mockResolvedValue(existingBlock);

      const result = await service.unblockUser(blockerId, targetUserId);

      expect(blockRepo.remove).toHaveBeenCalledWith(existingBlock);
      expect(eventStreamService.publish).toHaveBeenCalledTimes(1);
      const publishedEvent = eventStreamService.publish.mock.calls[0][0];
      expect(publishedEvent).toBeInstanceOf(UserUnblockedEvent);
      expect(publishedEvent.blockerId).toBe(blockerId);
      expect(publishedEvent.blockedId).toBe(targetUserId);
      expect(publishedEvent.getEventName()).toBe(UserUnblockedEvent.EVENT_NAME);
      expect(result).toEqual({
        blockerId,
        blockedId: targetUserId,
        isBlocked: false,
      });
    });

    it('returns idempotent isBlocked=false without publishing when not currently blocked', async () => {
      blockRepo.findOne.mockResolvedValue(null);

      const result = await service.unblockUser(blockerId, targetUserId);

      expect(blockRepo.remove).not.toHaveBeenCalled();
      expect(eventStreamService.publish).not.toHaveBeenCalled();
      expect(result).toEqual({
        blockerId,
        blockedId: targetUserId,
        isBlocked: false,
      });
    });
  });

  it('isUserBlocked returns true when block exists and false otherwise', async () => {
    blockRepo.findOne.mockResolvedValueOnce(
      UserBlock.create(undefined, blockerId, targetUserId),
    );
    expect(await service.isUserBlocked(blockerId, targetUserId)).toBe(true);

    blockRepo.findOne.mockResolvedValueOnce(null);
    expect(await service.isUserBlocked(blockerId, targetUserId)).toBe(false);
  });

  it('blocks and unblocks via blockUser() and unblockUser()', async () => {
    const dto: BlockUserReqDto = { targetUserId };
    blockRepo.findOne.mockResolvedValue(null);

    const blockRes = await service.blockUser(blockerId, dto);
    expect(blockRes.isBlocked).toBe(true);
    expect(blockRepo.save).toHaveBeenCalled();

    const unblockRes = await service.unblockUser(blockerId, targetUserId);
    expect(unblockRes.isBlocked).toBe(false);
  });
});

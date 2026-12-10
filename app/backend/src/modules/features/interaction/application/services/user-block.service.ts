import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserBlock } from '../../domain/entities/user-block.entity';
import { UserBlockedEvent } from '../../domain/events/user-blocked.event';
import { UserUnblockedEvent } from '../../domain/events/user-unblocked.event';
import { BlockUserReqDto } from '../../dtos/req.dto';
import { BlockStatusResDto } from '../../dtos/res.dto';
import { BlockUserUseCase } from '../usecases/block-user.usecase';
import { UnblockUserUseCase } from '../usecases/unblock-user.usecase';
import { UserBlockQueryContract } from '../../contracts/user-block-query.contract';
import {
  EVENT_STREAM_SERVICE,
  EventStreamServiceContract,
} from '../../../../core/messaging';
import { UserService } from '../../../user/application/services/user.service';

@Injectable()
export class UserBlockService
  implements BlockUserUseCase, UnblockUserUseCase, UserBlockQueryContract
{
  constructor(
    @InjectRepository(UserBlock)
    private readonly blockRepo: Repository<UserBlock>,
    @Inject(EVENT_STREAM_SERVICE)
    private readonly eventStreamService: EventStreamServiceContract,
    private readonly userService: UserService,
  ) {}

  execute(blockerId: string, dto: BlockUserReqDto): Promise<BlockStatusResDto>;
  execute(blockerId: string, targetUserId: string): Promise<BlockStatusResDto>;
  async execute(
    blockerId: string,
    dtoOrTargetId: BlockUserReqDto | string,
  ): Promise<BlockStatusResDto> {
    if (typeof dtoOrTargetId === 'string') {
      return this.unblockUser(blockerId, dtoOrTargetId);
    }
    return this.blockUser(blockerId, dtoOrTargetId);
  }

  async blockUser(
    blockerId: string,
    dto: BlockUserReqDto,
  ): Promise<BlockStatusResDto> {
    if (blockerId === dto.targetUserId) {
      throw new BadRequestException('You cannot block yourself');
    }

    await this.userService.getUserById(dto.targetUserId);

    const existing = await this.blockRepo.findOne({
      where: {
        blockerId,
        blockedId: dto.targetUserId,
      },
    });

    if (existing) {
      return BlockStatusResDto.of(blockerId, dto.targetUserId, true);
    }

    const block = UserBlock.create(undefined, blockerId, dto.targetUserId);
    await this.blockRepo.save(block);

    await this.eventStreamService.publish(
      new UserBlockedEvent(blockerId, dto.targetUserId),
    );

    return BlockStatusResDto.of(blockerId, dto.targetUserId, true);
  }

  async unblockUser(
    blockerId: string,
    targetUserId: string,
  ): Promise<BlockStatusResDto> {
    if (blockerId === targetUserId) {
      throw new BadRequestException('You cannot unblock yourself');
    }

    await this.userService.getUserById(targetUserId);

    const existing = await this.blockRepo.findOne({
      where: {
        blockerId,
        blockedId: targetUserId,
      },
    });

    if (existing) {
      await this.blockRepo.remove(existing);
      await this.eventStreamService.publish(
        new UserUnblockedEvent(blockerId, targetUserId),
      );
    }

    return BlockStatusResDto.of(blockerId, targetUserId, false);
  }

  async isUserBlocked(
    blockerId: string,
    targetUserId: string,
  ): Promise<boolean> {
    const existing = await this.blockRepo.findOne({
      where: {
        blockerId,
        blockedId: targetUserId,
      },
    });
    return Boolean(existing);
  }
}

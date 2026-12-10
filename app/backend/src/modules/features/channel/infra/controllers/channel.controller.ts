import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, JwtGuard } from '../../../auth/contracts/auth.contract';
import { ChannelService } from '../../application/services/channel.service';
import { UpdateChannelReqDto } from '../../dtos/req.dto';
import {
  ChannelDetailResDto,
  FollowStatusResDto,
  SubscribedChannelResDto,
} from '../../dtos/res.dto';
import { OptionalJwtGuard } from '../guards/optional-jwt.guard';

@Controller(['channels', 'api/channels'])
export class ChannelController {
  constructor(private readonly channelService: ChannelService) {}

  @Get('me')
  @UseGuards(JwtGuard)
  async getMyChannel(
    @CurrentUser('userId') userId: string,
  ): Promise<ChannelDetailResDto> {
    return this.channelService.getMyChannel(userId);
  }

  @Get('subscriptions')
  @UseGuards(JwtGuard)
  async getSubscriptions(
    @CurrentUser('userId') userId: string,
  ): Promise<SubscribedChannelResDto[]> {
    return this.channelService.getSubscriptions(userId);
  }

  @Get(':identifier')
  @UseGuards(OptionalJwtGuard)
  async viewChannel(
    @Param('identifier') identifier: string,
    @CurrentUser('userId') viewerId?: string | null,
  ): Promise<ChannelDetailResDto> {
    return this.channelService.viewChannel(identifier, viewerId ?? null);
  }

  @Patch(':channelId')
  @UseGuards(JwtGuard)
  async updateChannel(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateChannelReqDto,
  ): Promise<ChannelDetailResDto> {
    return this.channelService.updateChannel(channelId, userId, dto);
  }

  @Post(':channelId/follow')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async followChannel(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ): Promise<FollowStatusResDto> {
    return this.channelService.followCreator(channelId, userId);
  }

  @Delete(':channelId/follow')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async unfollowChannel(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ): Promise<FollowStatusResDto> {
    return this.channelService.unfollowCreator(channelId, userId);
  }

  @Post(':channelId/unfollow')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async unfollowChannelPost(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ): Promise<FollowStatusResDto> {
    return this.channelService.unfollowCreator(channelId, userId);
  }
}

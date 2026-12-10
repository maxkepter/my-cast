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
import {
  CurrentUser,
  JwtGuard,
  OptionalJwtGuard,
} from '../../../auth/contracts/auth.contract';
import { ChannelService } from '../../application/services/channel.service';
import { UpdateChannelReq } from '../../dtos/req.dto';
import {
  ChannelDetailRes,
  FollowStatusRes,
  SubscribedChannelRes,
} from '../../dtos/res.dto';

@Controller(['channels', 'api/channels'])
export class ChannelController {
  constructor(private readonly channelService: ChannelService) {}

  @Get('me')
  @UseGuards(JwtGuard)
  async getMyChannel(
    @CurrentUser('userId') userId: string,
  ): Promise<ChannelDetailRes> {
    return this.channelService.getMyChannel(userId);
  }

  @Get('subscriptions')
  @UseGuards(JwtGuard)
  async getSubscriptions(
    @CurrentUser('userId') userId: string,
  ): Promise<SubscribedChannelRes[]> {
    return this.channelService.getSubscriptions(userId);
  }

  @Get(':identifier')
  @UseGuards(OptionalJwtGuard)
  async viewChannel(
    @Param('identifier') identifier: string,
    @CurrentUser('userId') viewerId?: string | null,
  ): Promise<ChannelDetailRes> {
    return this.channelService.viewChannel(identifier, viewerId ?? null);
  }

  @Patch(':channelId')
  @UseGuards(JwtGuard)
  async updateChannel(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: UpdateChannelReq,
  ): Promise<ChannelDetailRes> {
    return this.channelService.updateChannel(channelId, userId, dto);
  }

  @Post(':channelId/follow')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async followChannel(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ): Promise<FollowStatusRes> {
    return this.channelService.followCreator(channelId, userId);
  }

  @Delete(':channelId/follow')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async unfollowChannel(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ): Promise<FollowStatusRes> {
    return this.channelService.unfollowCreator(channelId, userId);
  }

  @Post(':channelId/unfollow')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async unfollowChannelPost(
    @Param('channelId') channelId: string,
    @CurrentUser('userId') userId: string,
  ): Promise<FollowStatusRes> {
    return this.channelService.unfollowCreator(channelId, userId);
  }
}

import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, JwtGuard } from '../../../auth/contracts/auth.contract';
import { WatchHistoryService } from '../../application/services/watch-history.service';
import { WatchHistoryQueryReq } from '../../dtos/req.dto';
import { WatchVideoRes } from '../../dtos/res.dto';
import { Page } from '../../../../../common/dtos/page.dto';

@Controller(['videos/history', 'api/videos/history'])
export class WatchHistoryController {
  constructor(private readonly watchHistoryService: WatchHistoryService) {}

  @Get('me')
  @UseGuards(JwtGuard)
  async getMyWatchHistory(
    @CurrentUser('userId') userId: string,
    @Query() query?: WatchHistoryQueryReq,
  ): Promise<WatchVideoRes[] | Page<WatchVideoRes>> {
    if (query?.page && query?.size) {
      return this.watchHistoryService.viewWatchHistory(userId, query);
    }
    return this.watchHistoryService.viewWatchHistory(userId);
  }

  @Delete('me/:videoId')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFromWatchHistory(
    @CurrentUser('userId') userId: string,
    @Param('videoId') videoId: string,
  ): Promise<void> {
    await this.watchHistoryService.removeFromWatchHistory(userId, videoId);
  }

  @Delete('me')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async clearWatchHistory(
    @CurrentUser('userId') userId: string,
  ): Promise<void> {
    await this.watchHistoryService.clearWatchHistory(userId);
  }
}

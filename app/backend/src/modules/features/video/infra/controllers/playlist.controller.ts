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
  Query,
  UseGuards,
} from '@nestjs/common';
import { Page } from '../../../../../common/dtos/page.dto';
import { CurrentUser, JwtGuard } from '../../../auth/contracts/auth.contract';
import { PlaylistService } from '../../application/services/playlist.service';
import {
  AddVideoToPlaylistReq,
  CreatePlaylistReq,
  PlaylistQueryReq,
  UpdatePlaylistReq,
} from '../../dtos/req.dto';
import { PlaylistRes } from '../../dtos/res.dto';
import { OptionalJwtGuard } from '../guards/optional-jwt.guard';

@Controller(['playlists', 'api/playlists'])
export class PlaylistController {
  constructor(private readonly playlistService: PlaylistService) {}

  @Post()
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.CREATED)
  async createPlaylist(
    @CurrentUser('userId') userId: string,
    @Body() req: CreatePlaylistReq,
  ): Promise<PlaylistRes> {
    return this.playlistService.createPlaylist(userId, req);
  }

  @Get('me')
  @UseGuards(JwtGuard)
  async getMyPlaylists(
    @CurrentUser('userId') userId: string,
    @Query() query?: PlaylistQueryReq,
  ): Promise<PlaylistRes[] | Page<PlaylistRes>> {
    if (query?.page && query?.size) {
      return this.playlistService.getPlayListByAuthorId(
        userId,
        userId,
        query,
      );
    }
    return this.playlistService.getPlayListByAuthorId(userId, userId);
  }

  @Get('author/:authorId')
  @UseGuards(OptionalJwtGuard)
  async getPlaylistsByAuthor(
    @Param('authorId') authorId: string,
    @CurrentUser('userId') userId?: string | null,
    @Query() query?: PlaylistQueryReq,
  ): Promise<PlaylistRes[] | Page<PlaylistRes>> {
    if (query?.page && query?.size) {
      return this.playlistService.getPlayListByAuthorId(
        authorId,
        userId ?? null,
        query,
      );
    }
    return this.playlistService.getPlayListByAuthorId(authorId, userId ?? null);
  }

  @Post(':playlistId/videos')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.OK)
  async addVideoToPlaylist(
    @CurrentUser('userId') userId: string,
    @Param('playlistId') playlistId: string,
    @Body() body: AddVideoToPlaylistReq,
  ): Promise<PlaylistRes> {
    const req: AddVideoToPlaylistReq = {
      ...body,
      playlistId,
    };
    return this.playlistService.addVideoToPlaylist(userId, req);
  }

  @Delete(':playlistId/videos/:videoId')
  @UseGuards(JwtGuard)
  async removeVideoFromPlaylist(
    @CurrentUser('userId') userId: string,
    @Param('playlistId') playlistId: string,
    @Param('videoId') videoId: string,
  ): Promise<PlaylistRes> {
    return this.playlistService.removeVideoFromPlaylist(
      userId,
      playlistId,
      videoId,
    );
  }

  @Get(':playlistId')
  @UseGuards(OptionalJwtGuard)
  async getPlaylist(
    @Param('playlistId') playlistId: string,
    @CurrentUser('userId') userId?: string | null,
  ): Promise<PlaylistRes | Page<PlaylistRes>> {
    return this.playlistService.watchPlaylist(playlistId, userId ?? null);
  }

  @Patch(':playlistId')
  @UseGuards(JwtGuard)
  async updatePlaylist(
    @CurrentUser('userId') userId: string,
    @Param('playlistId') playlistId: string,
    @Body() req: UpdatePlaylistReq,
  ): Promise<PlaylistRes> {
    return this.playlistService.updatePlaylist(userId, playlistId, req);
  }

  @Delete(':playlistId')
  @UseGuards(JwtGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async deletePlaylist(
    @CurrentUser('userId') userId: string,
    @Param('playlistId') playlistId: string,
  ): Promise<void> {
    await this.playlistService.deletePlaylist(userId, playlistId);
  }
}

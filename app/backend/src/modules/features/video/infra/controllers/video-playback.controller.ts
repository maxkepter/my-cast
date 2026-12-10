import {
  Controller,
  Get,
  Header,
  Optional,
  Param,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Page } from '../../../../../common/dtos/page.dto';
import { CurrentUser } from '../../../auth/contracts/auth.contract';
import { PlaybackTokenService } from '../../application/services/playback-token.service';
import { VideoPlaybackService } from '../../application/services/video-playback.service';
import { VideoSearchQueryService } from '../../application/services/video-search-query.service';
import { SearchVideoCandidate } from '../../contracts/video-search.contract';
import { WatchVideoRes } from '../../dtos/res.dto';
import { OptionalJwtGuard } from '../guards/optional-jwt.guard';

@Controller(['videos', 'api/videos'])
export class VideoPlaybackController {
  constructor(
    private readonly videoPlaybackService: VideoPlaybackService,
    private readonly playbackTokenService: PlaybackTokenService,
    @Optional()
    private readonly videoSearchQueryService?: VideoSearchQueryService,
  ) {}

  @Get('author/:authorId')
  @UseGuards(OptionalJwtGuard)
  async getAuthorPublicVideos(
    @Param('authorId') authorId: string,
    @Query('page') page = '1',
    @Query('size') size = '20',
  ): Promise<Page<SearchVideoCandidate>> {
    const parsedPage = Number.parseInt(page, 10);
    const parsedSize = Number.parseInt(size, 10);
    const safePage = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const safeSize =
      Number.isFinite(parsedSize) && parsedSize > 0
        ? Math.min(50, parsedSize)
        : 20;

    if (!this.videoSearchQueryService) {
      return Page.of([], 0, { page: safePage, size: safeSize });
    }

    return this.videoSearchQueryService.getAuthorPublicVideos(
      authorId,
      safePage,
      safeSize,
    );
  }

  @Get(':videoId/watch')
  @UseGuards(OptionalJwtGuard)
  async watchVideo(
    @Param('videoId') videoId: string,
    @CurrentUser('userId') userId?: string | null,
    @Req() req?: Request,
  ): Promise<WatchVideoRes> {
    const clientIp = this.extractClientIp(req);
    return this.videoPlaybackService.watchVideo(
      videoId,
      userId ?? null,
      clientIp,
    );
  }

  @Get(':videoId/hls/master.m3u8')
  @UseGuards(OptionalJwtGuard)
  @Header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  async getMasterManifest(
    @Param('videoId') videoId: string,
    @CurrentUser('userId') userId?: string | null,
    @Query('pt') pt?: string,
  ): Promise<string> {
    const effectiveViewerId = this.resolveEffectiveViewerId(
      videoId,
      userId,
      pt,
    );
    return this.videoPlaybackService.getMasterManifest(
      videoId,
      effectiveViewerId,
      pt,
    );
  }

  @Get(':videoId/hls/:rendition/playlist.m3u8')
  @UseGuards(OptionalJwtGuard)
  @Header('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  async getRenditionManifest(
    @Param('videoId') videoId: string,
    @Param('rendition') rendition: string,
    @CurrentUser('userId') userId?: string | null,
    @Query('pt') pt?: string,
  ): Promise<string> {
    const effectiveViewerId = this.resolveEffectiveViewerId(
      videoId,
      userId,
      pt,
    );
    return this.videoPlaybackService.getRenditionManifest(
      videoId,
      rendition,
      effectiveViewerId,
    );
  }

  @Get(':videoId/storyboard.vtt')
  @UseGuards(OptionalJwtGuard)
  @Header('Content-Type', 'text/vtt; charset=utf-8')
  @Header('Cache-Control', 'private, no-store')
  async getStoryboardVtt(
    @Param('videoId') videoId: string,
    @CurrentUser('userId') userId?: string | null,
    @Query('pt') pt?: string,
  ): Promise<string> {
    const effectiveViewerId = this.resolveEffectiveViewerId(
      videoId,
      userId,
      pt,
    );
    return this.videoPlaybackService.getStoryboardVtt(
      videoId,
      effectiveViewerId,
    );
  }

  private resolveEffectiveViewerId(
    videoId: string,
    jwtUserId?: string | null,
    pt?: string,
  ): string | null {
    if (jwtUserId) {
      return jwtUserId;
    }
    if (pt) {
      return this.playbackTokenService.verifyToken(pt, videoId);
    }
    return null;
  }

  private extractClientIp(req?: Request): string | null {
    if (!req) {
      return null;
    }
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip ?? null;
  }
}

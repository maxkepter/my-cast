import 'reflect-metadata';
import { HEADERS_METADATA } from '@nestjs/common/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaybackTokenService } from '../../application/services/playback-token.service';
import { VideoPlaybackController } from './video-playback.controller';

describe('VideoPlaybackController', () => {
  const videoId = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';

  let controller: VideoPlaybackController;
  let playbackService: any;
  let tokenService: PlaybackTokenService;

  beforeEach(() => {
    playbackService = {
      watchVideo: vi.fn().mockResolvedValue({ videoId }),
      getMasterManifest: vi.fn().mockResolvedValue('#EXTM3U'),
      getRenditionManifest: vi.fn().mockResolvedValue('#EXTM3U'),
      getStoryboardVtt: vi.fn().mockResolvedValue('WEBVTT'),
    };
    tokenService = new PlaybackTokenService();
    controller = new VideoPlaybackController(playbackService, tokenService);
  });

  it('forwards clientIp and viewerId on watchVideo', async () => {
    await controller.watchVideo(videoId, userId, {
      headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
      ip: '127.0.0.1',
    } as any);

    expect(playbackService.watchVideo).toHaveBeenCalledWith(
      videoId,
      userId,
      '203.0.113.5',
    );
  });

  it('authenticates via ?pt= fallback when JWT userId is absent', async () => {
    const pt = tokenService.issueToken(videoId, userId, 300);

    await controller.getMasterManifest(videoId, null, pt);
    expect(playbackService.getMasterManifest).toHaveBeenCalledWith(
      videoId,
      userId,
      pt,
    );

    await controller.getRenditionManifest(videoId, '720p', null, pt);
    expect(playbackService.getRenditionManifest).toHaveBeenCalledWith(
      videoId,
      '720p',
      userId,
    );

    await controller.getStoryboardVtt(videoId, null, pt);
    expect(playbackService.getStoryboardVtt).toHaveBeenCalledWith(
      videoId,
      userId,
    );
  });

  it('degrades safely to viewerId=null when ?pt= is invalid or expired', async () => {
    await controller.getMasterManifest(videoId, null, 'bad.token');
    expect(playbackService.getMasterManifest).toHaveBeenCalledWith(
      videoId,
      null,
      'bad.token',
    );
  });

  it('prefers JWT userId over ?pt= when both are present', async () => {
    const otherPt = tokenService.issueToken(videoId, 'other-user', 300);
    await controller.getRenditionManifest(videoId, '720p', userId, otherPt);

    expect(playbackService.getRenditionManifest).toHaveBeenCalledWith(
      videoId,
      '720p',
      userId,
    );
  });

  it('sets Cache-Control: private, no-store and proper Content-Type on manifest & VTT endpoints', () => {
    const masterHeaders = Reflect.getMetadata(
      HEADERS_METADATA,
      VideoPlaybackController.prototype.getMasterManifest,
    );
    const renditionHeaders = Reflect.getMetadata(
      HEADERS_METADATA,
      VideoPlaybackController.prototype.getRenditionManifest,
    );
    const vttHeaders = Reflect.getMetadata(
      HEADERS_METADATA,
      VideoPlaybackController.prototype.getStoryboardVtt,
    );

    expect(masterHeaders).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, no-store' },
        {
          name: 'Content-Type',
          value: 'application/vnd.apple.mpegurl; charset=utf-8',
        },
      ]),
    );
    expect(renditionHeaders).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, no-store' },
        {
          name: 'Content-Type',
          value: 'application/vnd.apple.mpegurl; charset=utf-8',
        },
      ]),
    );
    expect(vttHeaders).toEqual(
      expect.arrayContaining([
        { name: 'Cache-Control', value: 'private, no-store' },
        { name: 'Content-Type', value: 'text/vtt; charset=utf-8' },
      ]),
    );
  });

  it('delegates GET /videos/author/:authorId to videoSearchQueryService with clamped pagination', async () => {
    const searchQueryService = {
      getAuthorPublicVideos: vi.fn().mockResolvedValue({
        data: [{ videoId: 'v-1', title: 'Author Video' }],
        total: 1,
        req: { page: 2, size: 50 },
      }),
    };
    const controllerWithSearch = new VideoPlaybackController(
      playbackService,
      tokenService,
      searchQueryService as any,
    );

    const res = await controllerWithSearch.getAuthorPublicVideos(
      'author-1',
      '2',
      '100',
    );

    expect(searchQueryService.getAuthorPublicVideos).toHaveBeenCalledWith(
      'author-1',
      2,
      50,
    );
    expect(res.total).toBe(1);
    expect(res.data).toHaveLength(1);
  });

  it('returns empty page on GET /videos/author/:authorId when videoSearchQueryService is omitted', async () => {
    const res = await controller.getAuthorPublicVideos('author-1', '1', '20');
    expect(res).toEqual({
      data: [],
      total: 0,
      req: { page: 1, size: 20 },
    });
  });
});

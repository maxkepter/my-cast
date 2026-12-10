import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockCacheService } from '../../../../core/cache/application/interface/cache-service.interface';
import { MockStorageContract } from '../../../../core/storage/contracts/mock/storage.contract.mock';
import { MockChannelQueryContract } from '../../../channel/contracts/mock/channel-query.contract.mock';
import { Video } from '../../domain/entities/video.entity';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { VideoPlaybackPolicy } from '../../domain/policies/video-playback.policy';
import { HlsManifestRewriter } from '../../domain/services/hls-manifest-rewriter';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { PlaybackTokenService } from './playback-token.service';
import { VideoPlaybackService } from './video-playback.service';

describe('VideoPlaybackService', () => {
  const videoId = '11111111-1111-4111-8111-111111111111';
  const authorId = '22222222-2222-4222-8222-222222222222';
  const viewerId = '33333333-3333-4333-8333-333333333333';

  let service: VideoPlaybackService;
  let videoRepo: any;
  let videoDailyViewRepo: any;
  let watchHistoryService: any;
  let storage: any;
  let cache: any;
  let tokenService: PlaybackTokenService;

  const makeProcessedVideo = (
    visibility = VideoVisibility.PUBLIC,
    status = VideoStatus.PROCESSED,
  ): Video => {
    const v = Video.create(
      videoId,
      authorId,
      'Description',
      'Title',
      `videos/${videoId}/thumbnail.jpg`,
      `videos/${videoId}/video.mp4`,
      10,
      VideoConfig.create(visibility, true),
      5,
      1,
      status,
    );
    v.processingMetadata = {
      processedEventId: 'evt-1',
      masterPlaylistKey: `videos/${videoId}/hls/master.m3u8`,
      thumbnailKey: `videos/${videoId}/thumbnails/thumb.jpg`,
      storyboardVttKey: `videos/${videoId}/storyboard/storyboard.vtt`,
      storyboardSpriteKeys: [`videos/${videoId}/storyboard/sprite_000.jpg`],
      previewKey: `videos/${videoId}/previews/preview.mp4`,
      renditions: ['720p', '480p'],
      duration: 125,
      width: 1280,
      height: 720,
    };
    return v;
  };

  beforeEach(() => {
    videoRepo = {
      findOne: vi.fn(),
      increment: vi.fn().mockResolvedValue(undefined),
    };
    videoDailyViewRepo = {
      query: vi.fn().mockResolvedValue(undefined),
    };
    watchHistoryService = {
      recordWatch: vi.fn().mockResolvedValue(undefined),
    };
    storage = {
      ...MockStorageContract,
      readObjectText: vi.fn(),
      getPublicPresignedDownloadUrl: vi.fn(async (key: string) => ({
        storageId: key,
        key,
        url: `https://public-s3.local/${key}?sig=1`,
        expiresIn: 3600,
      })),
      batchGetPublicPresignedDownloadUrls: vi.fn(
        async ({ keys }: { keys: string[] }) =>
          Object.fromEntries(
            keys.map((k) => [k, `https://public-s3.local/${k}?sig=batch`]),
          ),
      ),
    };
    cache = {
      ...MockCacheService,
      exists: vi.fn().mockResolvedValue(false),
      set: vi.fn().mockResolvedValue(undefined),
    };
    tokenService = new PlaybackTokenService();

    service = new VideoPlaybackService(
      videoRepo,
      new VideoPlaybackPolicy(),
      new HlsManifestRewriter(),
      tokenService,
      watchHistoryService,
      storage,
      cache,
      undefined,
      videoDailyViewRepo,
    );
  });

  describe('watchVideo', () => {
    it('throws NotFoundException when video does not exist', async () => {
      videoRepo.findOne.mockResolvedValue(null);
      await expect(service.watchVideo(videoId, viewerId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('increments views once per 30s cooldown, records watch history, and returns presigned assets + pt token', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      cache.exists.mockResolvedValue(false);

      const res = await service.watchVideo(videoId, viewerId, '127.0.0.1');

      expect(videoRepo.increment).toHaveBeenCalledWith({ videoId }, 'views', 1);
      expect(cache.set).toHaveBeenCalledWith(
        `video:view:cooldown:${videoId}:${viewerId}`,
        '1',
        30,
      );
      expect(watchHistoryService.recordWatch).toHaveBeenCalledWith(
        viewerId,
        videoId,
      );
      expect(res.views).toBe(11);
      expect(res.thumbnail).toBe(
        `https://public-s3.local/videos/${videoId}/thumbnail.jpg?sig=1`,
      );
      expect(res.previewUrl).toBe(
        `https://public-s3.local/videos/${videoId}/previews/preview.mp4?sig=1`,
      );
      expect(res.videoFile).toContain(
        `/api/videos/${videoId}/hls/master.m3u8?pt=`,
      );
      expect(res.storyboardVttUrl).toContain(
        `/api/videos/${videoId}/storyboard.vtt?pt=`,
      );
      expect(res.duration).toBe(125);
      expect(res.renditions).toEqual(['720p', '480p']);
    });

    it('skips view increment when 30s cooldown key exists and skips WatchHistory for guests', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      cache.exists.mockResolvedValue(true);

      const res = await service.watchVideo(videoId, null, '10.0.0.1');

      expect(videoRepo.increment).not.toHaveBeenCalled();
      expect(videoDailyViewRepo.query).not.toHaveBeenCalled();
      expect(watchHistoryService.recordWatch).not.toHaveBeenCalled();
      expect(cache.exists).toHaveBeenCalledWith(
        `video:view:cooldown:${videoId}:10.0.0.1`,
      );
      expect(res.views).toBe(10);
      expect(res.videoFile).toBe(`/api/videos/${videoId}/hls/master.m3u8`);
    });

    it('upserts video_daily_views with UTC YYYY-MM-DD when cooldown is not active', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      cache.exists.mockResolvedValue(false);
      const expectedUtcDate = new Date().toISOString().slice(0, 10);

      await service.watchVideo(videoId, viewerId, '127.0.0.1');

      expect(videoDailyViewRepo.query).toHaveBeenCalledTimes(1);
      expect(videoDailyViewRepo.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO video_daily_views'),
        [videoId, expectedUtcDate],
      );
    });

    it('does not fail video playback if video_daily_views upsert throws', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      cache.exists.mockResolvedValue(false);
      videoDailyViewRepo.query.mockRejectedValue(new Error('db write failed'));

      const res = await service.watchVideo(videoId, viewerId, '127.0.0.1');

      expect(res.views).toBe(11);
      expect(res.videoId).toBe(videoId);
    });

    it('hydrates channel metadata via ChannelQueryContract for authenticated viewer and guest', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      cache.exists.mockResolvedValue(false);
      const getChannelDetailSpy = vi.fn(
        MockChannelQueryContract.getChannelDetailByOwnerId,
      );
      const serviceWithChannel = new VideoPlaybackService(
        videoRepo,
        new VideoPlaybackPolicy(),
        new HlsManifestRewriter(),
        tokenService,
        watchHistoryService,
        storage,
        cache,
        undefined,
        videoDailyViewRepo,
        {
          ...MockChannelQueryContract,
          getChannelDetailByOwnerId: getChannelDetailSpy,
        },
      );

      const authRes = await serviceWithChannel.watchVideo(
        videoId,
        viewerId,
        '127.0.0.1',
      );
      expect(getChannelDetailSpy).toHaveBeenCalledWith(authorId, viewerId);
      expect(authRes.channel).toEqual({
        channelId: 'channel-uuid-1',
        ownerId: authorId,
        name: 'Sample Channel',
        handle: '@samplechannel',
        avatarUrl: '',
        followersCount: 42,
        isFollowedByViewer: true,
      });

      const guestRes = await serviceWithChannel.watchVideo(
        videoId,
        null,
        '127.0.0.1',
      );
      expect(getChannelDetailSpy).toHaveBeenCalledWith(authorId, null);
      expect(guestRes.channel?.isFollowedByViewer).toBe(false);
    });

    it('does not fail watchVideo if channelQuery throws', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      cache.exists.mockResolvedValue(false);
      const serviceWithFailingChannel = new VideoPlaybackService(
        videoRepo,
        new VideoPlaybackPolicy(),
        new HlsManifestRewriter(),
        tokenService,
        watchHistoryService,
        storage,
        cache,
        undefined,
        videoDailyViewRepo,
        {
          ...MockChannelQueryContract,
          getChannelDetailByOwnerId: vi
            .fn()
            .mockRejectedValue(new Error('channel service down')),
        },
      );

      const res = await serviceWithFailingChannel.watchVideo(
        videoId,
        viewerId,
        '127.0.0.1',
      );
      expect(res.videoId).toBe(videoId);
      expect(res.channel).toBeUndefined();
    });
  });

  describe('getMasterManifest & getRenditionManifest & getStoryboardVtt', () => {
    it('rewrites master.m3u8 with pt query param', async () => {
      videoRepo.findOne.mockResolvedValue(
        makeProcessedVideo(VideoVisibility.PRIVATE),
      );
      storage.readObjectText.mockResolvedValue(
        '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\n720p/playlist.m3u8',
      );

      const m3u8 = await service.getMasterManifest(
        videoId,
        authorId,
        'tok-123',
      );

      expect(m3u8).toContain(
        `/api/videos/${videoId}/hls/720p/playlist.m3u8?pt=tok-123`,
      );
    });

    it('denies PRIVATE video manifest to non-owner', async () => {
      videoRepo.findOne.mockResolvedValue(
        makeProcessedVideo(VideoVisibility.PRIVATE),
      );

      await expect(
        service.getRenditionManifest(videoId, '720p', viewerId),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rewrites rendition playlist segments using batchGetPublicPresignedDownloadUrls', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      storage.readObjectText.mockResolvedValue(
        '#EXTM3U\n#EXTINF:6.0,\nsegment_000.ts\n#EXT-X-ENDLIST',
      );

      const m3u8 = await service.getRenditionManifest(videoId, '720p', null);

      expect(storage.batchGetPublicPresignedDownloadUrls).toHaveBeenCalledWith({
        folderKey: `videos/${videoId}/`,
        keys: [`videos/${videoId}/hls/720p/segment_000.ts`],
        expiresIn: 3600,
      });
      expect(m3u8).toContain(
        `https://public-s3.local/videos/${videoId}/hls/720p/segment_000.ts?sig=batch`,
      );
    });

    it('rewrites storyboard.vtt preserving #xywh fragments', async () => {
      videoRepo.findOne.mockResolvedValue(makeProcessedVideo());
      storage.readObjectText.mockResolvedValue(
        'WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nsprite_000.jpg#xywh=0,0,160,90',
      );

      const vtt = await service.getStoryboardVtt(videoId, null);

      expect(vtt).toContain(
        `https://public-s3.local/videos/${videoId}/storyboard/sprite_000.jpg?sig=batch#xywh=0,0,160,90`,
      );
    });
  });
});

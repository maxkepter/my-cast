import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VideoAssetUrlService } from './video-asset-url.service';
import { VideoSearchQueryService } from './video-search-query.service';
import { Video } from '../../domain/entities/video.entity';
import { Playlist } from '../../domain/entities/playlist.entity';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { PlaylistVisibility } from '../../domain/enums/playlist-visibility.enum';

describe('VideoSearchQueryService', () => {
  let service: VideoSearchQueryService;
  let videoRepo: any;
  let playlistRepo: any;
  let storage: any;

  const createQueryBuilderMock = (result: {
    getMany?: any[];
    getManyAndCount?: [any[], number];
  }) => {
    const qb: any = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getMany: vi.fn().mockResolvedValue(result.getMany ?? []),
      getManyAndCount: vi
        .fn()
        .mockResolvedValue(result.getManyAndCount ?? [[], 0]),
    };
    return qb;
  };

  const makeVideo = (overrides: Partial<Video> = {}): Video => {
    const video = Video.create(
      overrides.videoId ?? 'vid-1',
      overrides.authorId ?? 'author-1',
      overrides.description ?? 'Clean Architecture tutorial',
      overrides.title ?? 'NestJS Search Guide',
      overrides.thumbnail ?? 'videos/vid-1/thumb.jpg',
      overrides.videoFile ?? 'videos/vid-1/master.m3u8',
      overrides.views ?? 1200,
      overrides.config ?? VideoConfig.create(VideoVisibility.PUBLIC, true),
      overrides.likesCount ?? 50,
      overrides.sharesCount ?? 10,
    );
    video.videoStatus = overrides.videoStatus ?? VideoStatus.PROCESSED;
    video.processingMetadata = overrides.processingMetadata ?? {
      masterPlaylistKey: 'videos/vid-1/master.m3u8',
      thumbnailKey: 'videos/vid-1/thumb.jpg',
      storyboardVttKey: 'videos/vid-1/storyboard.vtt',
      storyboardSpriteKeys: ['videos/vid-1/sprite_0.jpg'],
      previewKey: 'videos/vid-1/preview.mp4',
      renditions: ['720p'],
      duration: 245,
      width: 1280,
      height: 720,
      processedEventId: 'evt-1',
    };
    video.createdAt =
      overrides.createdAt ?? new Date('2026-12-01T10:00:00.000Z');
    return video;
  };

  const makePlaylist = (overrides: Partial<Playlist> = {}): Playlist => {
    const playlist = Playlist.create(
      overrides.playlistId ?? 'pl-1',
      overrides.authorId ?? 'author-1',
      overrides.title ?? 'MyCast Originals',
      overrides.description ?? 'Best episodes',
      overrides.visibility ?? PlaylistVisibility.PUBLIC,
      overrides.videoIds ?? ['vid-1', 'vid-2'],
    );
    playlist.createdAt =
      overrides.createdAt ?? new Date('2026-12-01T10:00:00.000Z');
    playlist.updatedAt =
      overrides.updatedAt ?? new Date('2026-12-05T10:00:00.000Z');
    return playlist;
  };

  beforeEach(() => {
    videoRepo = {
      createQueryBuilder: vi.fn(),
    };
    playlistRepo = {
      createQueryBuilder: vi.fn(),
    };
    storage = {
      getPublicPresignedDownloadUrl: vi.fn(async (key: string) => ({
        storageId: key,
        key,
        url: `https://cdn.mycast.local/${key}?sig=1`,
      })),
    };

    service = new VideoSearchQueryService(
      videoRepo,
      playlistRepo,
      new VideoAssetUrlService(storage),
    );
  });

  describe('searchPublicVideos', () => {
    it('returns empty array when query is blank or limit is 0', async () => {
      await expect(
        service.searchPublicVideos({ query: '   ', tokens: [], limit: 10 }),
      ).resolves.toEqual([]);
      await expect(
        service.searchPublicVideos({
          query: 'mycast',
          tokens: ['mycast'],
          limit: 0,
        }),
      ).resolves.toEqual([]);
      expect(videoRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('escapes SQL wildcards and applies public processed filter', async () => {
      const video = makeVideo();
      const qb = createQueryBuilderMock({ getMany: [video] });
      videoRepo.createQueryBuilder.mockReturnValue(qb);

      const results = await service.searchPublicVideos({
        query: '100%_test\\query',
        tokens: ['100%_test\\query'],
        limit: 20,
      });

      expect(qb.where).toHaveBeenCalledWith(
        'v.videoStatus = :processedStatus',
        { processedStatus: VideoStatus.PROCESSED },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        '(v."visibility" = :publicVisibility OR (v."visibility" = :scheduledVisibility AND v."scheduledAt" IS NOT NULL AND v."scheduledAt" <= :now))',
        expect.objectContaining({
          publicVisibility: VideoVisibility.PUBLIC,
          scheduledVisibility: VideoVisibility.SCHEDULED,
        }),
      );

      // Inspect the Brackets callback passed to andWhere
      const bracketsCall = qb.andWhere.mock.calls.find(
        (call: any[]) => typeof call[0]?.whereFactory === 'function',
      );
      expect(bracketsCall).toBeDefined();

      const innerQb: any = {
        where: vi.fn().mockReturnThis(),
        orWhere: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
      };
      bracketsCall[0].whereFactory(innerQb);

      expect(innerQb.where).toHaveBeenCalledWith(
        "v.title ILIKE :phrasePattern ESCAPE '\\'",
        { phrasePattern: '%100\\%\\_test\\\\query%' },
      );
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        videoId: 'vid-1',
        thumbnailUrl: 'https://cdn.mycast.local/videos/vid-1/thumb.jpg?sig=1',
        durationSeconds: 245,
      });
    });

    it('falls back to empty thumbnailUrl when presign fails', async () => {
      const video = makeVideo({ thumbnail: 'videos/vid-1/missing.jpg' });
      const qb = createQueryBuilderMock({ getMany: [video] });
      videoRepo.createQueryBuilder.mockReturnValue(qb);
      storage.getPublicPresignedDownloadUrl.mockRejectedValue(
        new Error('S3 down'),
      );

      const results = await service.searchPublicVideos({
        query: 'NestJS',
        tokens: ['nestjs'],
        limit: 10,
      });

      expect(results[0].thumbnailUrl).toBe('');
    });
  });

  describe('searchPublicPlaylists', () => {
    it('queries PUBLIC playlists and batch-loads first public video thumbnail', async () => {
      const pl1 = makePlaylist({
        playlistId: 'pl-1',
        videoIds: ['vid-private', 'vid-1'],
      });
      const pl2 = makePlaylist({
        playlistId: 'pl-2',
        title: 'Empty Playlist',
        videoIds: [],
      });
      const plQb = createQueryBuilderMock({ getMany: [pl1, pl2] });
      playlistRepo.createQueryBuilder.mockReturnValue(plQb);

      const vid1 = makeVideo({
        videoId: 'vid-1',
        thumbnail: 'videos/vid-1/thumb.jpg',
      });
      const vidQb = createQueryBuilderMock({ getMany: [vid1] });
      videoRepo.createQueryBuilder.mockReturnValue(vidQb);

      const results = await service.searchPublicPlaylists({
        query: 'MyCast',
        tokens: ['mycast'],
        limit: 10,
      });

      expect(plQb.where).toHaveBeenCalledWith(
        'p.visibility = :publicVisibility',
        { publicVisibility: PlaylistVisibility.PUBLIC },
      );
      expect(videoRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(storage.getPublicPresignedDownloadUrl).toHaveBeenCalledTimes(1);
      expect(results).toHaveLength(2);
      expect(results[0]).toMatchObject({
        playlistId: 'pl-1',
        videoCount: 2,
        thumbnailUrl: 'https://cdn.mycast.local/videos/vid-1/thumb.jpg?sig=1',
      });
      expect(results[1]).toMatchObject({
        playlistId: 'pl-2',
        videoCount: 0,
        thumbnailUrl: '',
      });
    });
  });

  describe('getAuthorPublicVideos', () => {
    it('returns paginated public videos for an author', async () => {
      const video = makeVideo({ authorId: 'author-99' });
      const qb = createQueryBuilderMock({
        getManyAndCount: [[video], 1],
      });
      videoRepo.createQueryBuilder.mockReturnValue(qb);

      const page = await service.getAuthorPublicVideos('author-99', 2, 10);

      expect(qb.andWhere).toHaveBeenCalledWith('v.authorId = :authorId', {
        authorId: 'author-99',
      });
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
      expect(page.total).toBe(1);
      expect(page.req).toEqual({ page: 2, size: 10 });
      expect(page.data).toHaveLength(1);
      expect(page.data[0].videoId).toBe('vid-1');
    });

    it('returns empty page when authorId is blank', async () => {
      const page = await service.getAuthorPublicVideos('  ', 1, 20);
      expect(page).toEqual({
        data: [],
        total: 0,
        req: { page: 1, size: 20 },
      });
      expect(videoRepo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });
});

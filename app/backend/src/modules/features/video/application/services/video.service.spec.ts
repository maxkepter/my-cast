import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { VideoService } from './video.service';
import { VideoAssetUrlService } from './video-asset-url.service';
import { Video } from '../../domain/entities/video.entity';
import { VideoDailyView } from '../../domain/entities/video-daily-view.entity';
import { WatchHistory } from '../../domain/entities/watch-history.entity';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { VideoPlaybackPolicy } from '../../domain/policies/video-playback.policy';
import { VideoUpdatedEvent } from '../../domain/events/video-updated.event';
import { VideoDeletedEvent } from '../../domain/events/video-deleted.event';
import type {
  EventStreamServiceContract,
  OutboxRes,
  QueueServiceContract,
} from '../../../../core/messaging';
import {
  DeleteStorageEvent,
  type StorageContract,
} from '../../../../core/storage';
import { MockStorageContract } from '../../../../core/storage/contracts/mock/storage.contract.mock';

describe('VideoService', () => {
  let service: VideoService;
  let videoRepo: any;
  let watchHistoryRepo: any;
  let storage: StorageContract;
  let publishMock: ReturnType<
    typeof vi.fn<EventStreamServiceContract['publish']>
  >;
  let eventStreamService: EventStreamServiceContract;
  let queuePublishMock: ReturnType<
    typeof vi.fn<QueueServiceContract['publish']>
  >;
  let queueService: QueueServiceContract;
  let txRemoveMock: ReturnType<typeof vi.fn>;
  let mockEm: EntityManager;
  let dataSource: DataSource;

  const VIDEO_ID = '11111111-1111-4111-8111-111111111101';

  const mockVideo = () =>
    Video.create(
      VIDEO_ID,
      'u-creator-1',
      'Initial Description',
      'Initial Title',
      'https://thumb.jpg',
      'https://video.mp4',
      100,
      VideoConfig.create(VideoVisibility.PUBLIC, true),
      10,
      2,
    );

  beforeEach(() => {
    videoRepo = {
      findOne: vi.fn(),
      save: vi.fn((entity) => Promise.resolve(entity)),
      remove: vi.fn().mockResolvedValue(undefined),
      createQueryBuilder: vi.fn(),
    };
    watchHistoryRepo = {
      find: vi.fn(),
    };
    storage = {
      ...MockStorageContract,
      getPublicPresignedDownloadUrl: vi.fn(async (key: string) => ({
        storageId: key,
        key,
        url: `https://public-s3.local/${key}?sig=1`,
        expiresIn: 3600,
      })),
    };

    publishMock = vi
      .fn<EventStreamServiceContract['publish']>()
      .mockResolvedValue([
        {
          id: 'outbox-1',
          eventId: 'evt-1',
          eventType: 'video.updated',
        } as OutboxRes,
      ]);
    eventStreamService = {
      publish: publishMock,
      publishMany: vi.fn().mockResolvedValue([]),
    };

    queuePublishMock = vi
      .fn<QueueServiceContract['publish']>()
      .mockResolvedValue([
        {
          id: 'outbox-2',
          eventId: 'evt-2',
          eventType: DeleteStorageEvent.EVENT_NAME,
        } as OutboxRes,
      ]);
    queueService = {
      publish: queuePublishMock,
      publishMany: vi.fn().mockResolvedValue([]),
    };

    txRemoveMock = vi.fn().mockResolvedValue(undefined);
    mockEm = {
      getRepository: vi.fn().mockReturnValue({ remove: txRemoveMock }),
    } as unknown as EntityManager;
    dataSource = {
      transaction: vi.fn(async (cb: (em: EntityManager) => Promise<unknown>) =>
        cb(mockEm),
      ),
    } as unknown as DataSource;

    service = new VideoService(
      videoRepo,
      eventStreamService,
      queueService,
      dataSource,
      watchHistoryRepo,
      new VideoAssetUrlService(storage),
      new VideoPlaybackPolicy(),
    );
  });

  describe('updateVideo', () => {
    it('should throw NotFoundException when video does not exist', async () => {
      videoRepo.findOne.mockResolvedValue(null);

      await expect(
        service.updateVideo('u-creator-1', 'v-non-existent', {
          title: 'New Title',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());

      await expect(
        service.updateVideo('u-other-user', 'v-101', {
          title: 'New Title',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw BadRequestException when SCHEDULED without scheduleAt', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());

      await expect(
        service.updateVideo('u-creator-1', 'v-101', {
          visibility: VideoVisibility.SCHEDULED,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when not SCHEDULED but scheduleAt provided', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());

      await expect(
        service.updateVideo('u-creator-1', 'v-101', {
          visibility: VideoVisibility.PUBLIC,
          scheduleAt: new Date(),
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should update video and publish VideoUpdatedEvent', async () => {
      const existing = mockVideo();
      videoRepo.findOne.mockResolvedValue(existing);

      const result = await service.updateVideo('u-creator-1', 'v-101', {
        title: 'Updated Title',
        description: 'Updated Description',
        visibility: VideoVisibility.PUBLIC,
        allowComments: false,
      });

      expect(result.title).toBe('Updated Title');
      expect(result.description).toBe('Updated Description');
      expect(result.config.allowComments).toBe(false);
      expect(videoRepo.save).toHaveBeenCalled();
      expect(publishMock).toHaveBeenCalledWith(expect.any(VideoUpdatedEvent));
    });

    it('should update video title via updateVideo', async () => {
      const existing = mockVideo();
      videoRepo.findOne.mockResolvedValue(existing);

      const result = await service.updateVideo('u-creator-1', 'v-101', {
        title: 'New via updateVideo',
      });

      expect(result.title).toBe('New via updateVideo');
    });
  });

  describe('deleteVideo', () => {
    it('should throw NotFoundException when video does not exist', async () => {
      videoRepo.findOne.mockResolvedValue(null);

      await expect(
        service.deleteVideo('u-creator-1', 'v-missing'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());

      await expect(service.deleteVideo('u-intruder', 'v-101')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should delete video, publish DeleteStorageEvent in transaction, and publish VideoDeletedEvent', async () => {
      const existing = mockVideo();
      videoRepo.findOne.mockResolvedValue(existing);

      await service.deleteVideo('u-creator-1', VIDEO_ID);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(txRemoveMock).toHaveBeenCalledWith(existing);
      expect(queuePublishMock).toHaveBeenCalledWith(
        expect.objectContaining({
          storageIds: [VideoStorageKeys.for(VIDEO_ID).folderKey],
        }),
        undefined,
        mockEm,
      );
      expect(publishMock).toHaveBeenCalledWith(expect.any(VideoDeletedEvent));
    });

    it('should delete video via deleteVideo', async () => {
      const existing = mockVideo();
      videoRepo.findOne.mockResolvedValue(existing);

      await service.deleteVideo('u-creator-1', VIDEO_ID);
      expect(txRemoveMock).toHaveBeenCalledWith(existing);
      expect(queuePublishMock).toHaveBeenCalledWith(
        expect.objectContaining({
          storageIds: [VideoStorageKeys.for(VIDEO_ID).folderKey],
        }),
        undefined,
        mockEm,
      );
    });
  });

  describe('VideoQueryContract', () => {
    it('getVideoBasicInfo returns null for unknown video', async () => {
      videoRepo.findOne.mockResolvedValue(null);
      const info = await service.getVideoBasicInfo('v-unknown');
      expect(info).toBeNull();
    });

    it('getVideoBasicInfo returns basic info for existing video', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());
      const info = await service.getVideoBasicInfo(VIDEO_ID);
      expect(info).toEqual({
        videoId: VIDEO_ID,
        authorId: 'u-creator-1',
        isCommentsAllowed: true,
        isActive: true,
      });
    });

    it('isAuthorOfVideo checks owner correctly', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());
      expect(await service.isAuthorOfVideo(VIDEO_ID, 'u-creator-1')).toBe(true);
      expect(await service.isAuthorOfVideo(VIDEO_ID, 'u-other')).toBe(false);
    });
  });

  describe('Recommendation VideoQueryContract methods', () => {
    const createMockQb = () => {
      const qb: any = {
        leftJoin: vi.fn().mockReturnThis(),
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        groupBy: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        addOrderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        getRawAndEntities: vi.fn(),
        getMany: vi.fn(),
      };
      return qb;
    };

    const makeProcessedVideo = (
      id: string,
      authorId: string,
      overrides?: Partial<{
        views: number;
        visibility: VideoVisibility;
        scheduledAt: Date;
        status: VideoStatus;
        thumbnail: string;
        duration: number;
      }>,
    ): Video => {
      const v = Video.create(
        id,
        authorId,
        `Desc ${id}`,
        `Title ${id}`,
        overrides?.thumbnail ?? `videos/${id}/thumb.jpg`,
        `videos/${id}/video.mp4`,
        overrides?.views ?? 100,
        VideoConfig.create(
          overrides?.visibility ?? VideoVisibility.PUBLIC,
          true,
          overrides?.scheduledAt,
        ),
        10,
        2,
        overrides?.status ?? VideoStatus.PROCESSED,
      );
      v.createdAt = new Date('2026-12-01T00:00:00Z');
      v.processingMetadata = {
        processedEventId: `evt-${id}`,
        masterPlaylistKey: `videos/${id}/hls/master.m3u8`,
        thumbnailKey: `videos/${id}/thumbnails/fallback.jpg`,
        storyboardVttKey: `videos/${id}/storyboard/storyboard.vtt`,
        storyboardSpriteKeys: [`videos/${id}/storyboard/sprite_000.jpg`],
        previewKey: `videos/${id}/previews/preview.mp4`,
        renditions: ['720p'],
        duration: overrides?.duration ?? 185,
        width: 1280,
        height: 720,
      };
      return v;
    };

    it('getTrendingVideosLast7Days queries 7-day UTC window, excludes IDs, filters authorId, and presigns thumbnails', async () => {
      const qb = createMockQb();
      const v1 = makeProcessedVideo('v-1', 'author-1', { views: 200 });
      const v2 = makeProcessedVideo('v-2', 'author-1', {
        views: 500,
        thumbnail: '',
      });
      qb.getRawAndEntities.mockResolvedValue({
        entities: [v1, v2],
        raw: [
          { v_videoId: 'v-1', views7d: '42' },
          { v_videoId: 'v-2', views7d: '0' },
        ],
      });
      videoRepo.createQueryBuilder.mockReturnValue(qb);

      const now = new Date();
      const expectedSinceDate = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6),
      )
        .toISOString()
        .slice(0, 10);

      const res = await service.getTrendingVideosLast7Days({
        limit: 30,
        authorId: 'author-1',
        excludeVideoIds: ['v-excluded', 'v-excluded'],
      });

      expect(qb.leftJoin).toHaveBeenCalledWith(
        VideoDailyView,
        'vdv',
        'vdv.videoId = v.videoId AND vdv.viewDate >= :sinceDate',
        { sinceDate: expectedSinceDate },
      );
      expect(qb.where).toHaveBeenCalledWith(
        'v.videoStatus = :processedStatus',
        { processedStatus: VideoStatus.PROCESSED },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('v.authorId = :authorId', {
        authorId: 'author-1',
      });
      expect(qb.andWhere).toHaveBeenCalledWith(
        'v.videoId NOT IN (:...excludeIds)',
        { excludeIds: ['v-excluded'] },
      );
      expect(qb.groupBy).toHaveBeenCalledWith('v.videoId');
      expect(qb.orderBy).toHaveBeenCalledWith(
        'COALESCE(SUM(vdv.views), 0)',
        'DESC',
      );
      expect(qb.addOrderBy).toHaveBeenCalledWith('v.views', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('v.createdAt', 'DESC');
      expect(qb.limit).toHaveBeenCalledWith(30);

      expect(res).toHaveLength(2);
      expect(res[0]).toMatchObject({
        videoId: 'v-1',
        views7d: 42,
        views: 200,
        durationSeconds: 185,
        thumbnailUrl: 'https://public-s3.local/videos/v-1/thumb.jpg?sig=1',
      });
      expect(res[1]).toMatchObject({
        videoId: 'v-2',
        views7d: 0,
        thumbnailUrl:
          'https://public-s3.local/videos/v-2/thumbnails/fallback.jpg?sig=1',
      });
    });

    it('getTrendingVideosLast7Days returns empty array when limit <= 0', async () => {
      const res = await service.getTrendingVideosLast7Days({ limit: 0 });
      expect(res).toEqual([]);
      expect(videoRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('getLatestVideosByAuthors returns empty array immediately when authorIds is empty', async () => {
      const res = await service.getLatestVideosByAuthors({
        authorIds: [],
        limit: 30,
      });
      expect(res).toEqual([]);
      expect(videoRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('getLatestVideosByAuthors filters by authorIds, visibility, excludeVideoIds, and orders by createdAt DESC', async () => {
      const qb = createMockQb();
      const v1 = makeProcessedVideo('v-sub-1', 'author-a');
      qb.getMany.mockResolvedValue([v1]);
      videoRepo.createQueryBuilder.mockReturnValue(qb);

      const res = await service.getLatestVideosByAuthors({
        authorIds: ['author-a', 'author-b', 'author-a'],
        limit: 30,
        excludeVideoIds: ['v-ignore'],
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        'v.authorId IN (:...authorIds)',
        { authorIds: ['author-a', 'author-b'] },
      );
      expect(qb.andWhere).toHaveBeenCalledWith(
        'v.videoId NOT IN (:...excludeIds)',
        { excludeIds: ['v-ignore'] },
      );
      expect(qb.orderBy).toHaveBeenCalledWith('v.createdAt', 'DESC');
      expect(qb.limit).toHaveBeenCalledWith(30);
      expect(res).toHaveLength(1);
      expect(res[0].videoId).toBe('v-sub-1');
    });

    it('getRecentWatchHistoryVideos filters out inaccessible videos, preserves limit, and presigns thumbnails', async () => {
      const viewerId = 'viewer-1';
      const validPublic = makeProcessedVideo('v-pub', 'other-author');
      const hiddenPrivate = makeProcessedVideo('v-priv', 'other-author', {
        visibility: VideoVisibility.PRIVATE,
      });
      const hiddenUnprocessed = makeProcessedVideo('v-proc', 'other-author', {
        status: VideoStatus.PROCESSING,
      });
      const validOwnPrivate = makeProcessedVideo('v-own-priv', viewerId, {
        visibility: VideoVisibility.PRIVATE,
      });

      const t1 = new Date('2026-12-08T10:00:00Z');
      const t2 = new Date('2026-12-08T09:00:00Z');
      const t3 = new Date('2026-12-08T08:00:00Z');
      const t4 = new Date('2026-12-08T07:00:00Z');

      watchHistoryRepo.find.mockResolvedValue([
        WatchHistory.create('h1', viewerId, 'v-pub', 10, t1),
        WatchHistory.create('h2', viewerId, 'v-priv', 10, t2),
        WatchHistory.create('h3', viewerId, 'v-proc', 10, t3),
        WatchHistory.create('h4', viewerId, 'v-own-priv', 10, t4),
      ]);
      const histories = await watchHistoryRepo.find();
      histories[0].video = validPublic;
      histories[1].video = hiddenPrivate;
      histories[2].video = hiddenUnprocessed;
      histories[3].video = validOwnPrivate;

      const res = await service.getRecentWatchHistoryVideos({
        userId: viewerId,
        limit: 10,
      });

      expect(watchHistoryRepo.find).toHaveBeenCalledWith({
        where: { userId: viewerId },
        relations: { video: true },
        order: { watchedAt: 'DESC' },
        take: 30,
      });
      expect(res.map((item) => item.videoId)).toEqual(['v-pub', 'v-own-priv']);
      expect(res[0].watchedAt).toEqual(t1);
      expect(res[0].thumbnailUrl).toBe(
        'https://public-s3.local/videos/v-pub/thumb.jpg?sig=1',
      );
    });

    it('VideoPlaybackPolicy.canRecommendPublicly allows only PROCESSED PUBLIC or due SCHEDULED videos', () => {
      const policy = new VideoPlaybackPolicy();
      const now = new Date('2026-12-08T12:00:00Z');

      expect(
        policy.canRecommendPublicly(
          makeProcessedVideo('v1', 'a1', {
            visibility: VideoVisibility.PUBLIC,
          }),
          now,
        ),
      ).toBe(true);
      expect(
        policy.canRecommendPublicly(
          makeProcessedVideo('v2', 'a1', {
            visibility: VideoVisibility.SCHEDULED,
            scheduledAt: new Date('2026-12-08T11:59:00Z'),
          }),
          now,
        ),
      ).toBe(true);
      expect(
        policy.canRecommendPublicly(
          makeProcessedVideo('v3', 'a1', {
            visibility: VideoVisibility.SCHEDULED,
            scheduledAt: new Date('2026-12-08T12:01:00Z'),
          }),
          now,
        ),
      ).toBe(false);
      expect(
        policy.canRecommendPublicly(
          makeProcessedVideo('v4', 'a1', {
            visibility: VideoVisibility.PRIVATE,
          }),
          now,
        ),
      ).toBe(false);
      expect(
        policy.canRecommendPublicly(
          makeProcessedVideo('v5', 'a1', {
            visibility: VideoVisibility.UNLISTED,
          }),
          now,
        ),
      ).toBe(false);
      expect(
        policy.canRecommendPublicly(
          makeProcessedVideo('v6', 'a1', { status: VideoStatus.UPLOADED }),
          now,
        ),
      ).toBe(false);
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MockStorageContract } from '../../../../core/storage/contracts/mock/storage.contract.mock';
import { WatchHistoryService } from './watch-history.service';
import { WatchHistory } from '../../domain/entities/watch-history.entity';
import { Video } from '../../domain/entities/video.entity';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { PageReq } from '../../../../../common/dtos/page.dto';

describe('WatchHistoryService', () => {
  let service: WatchHistoryService;
  let watchHistoryRepo: any;

  const mockVideo = (id: string) =>
    Video.create(
      id,
      'u-creator-1',
      `Desc ${id}`,
      `Title ${id}`,
      `https://thumb-${id}.jpg`,
      `https://video-${id}.mp4`,
      100,
      VideoConfig.create(VideoVisibility.PUBLIC, true),
      10,
      2,
    );

  const mockHistory = (id: string, videoId: string) => {
    const history = WatchHistory.create(`h-${id}`, 'u-user-1', videoId, 120);
    history.video = mockVideo(videoId);
    return history;
  };

  beforeEach(() => {
    watchHistoryRepo = {
      find: vi.fn(),
      findAndCount: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn((entity) => Promise.resolve(entity)),
      delete: vi.fn().mockResolvedValue({ affected: 1 }),
    };

    service = new WatchHistoryService(watchHistoryRepo);
  });

  it('should return array of WatchVideoRes without pagination', async () => {
    watchHistoryRepo.find.mockResolvedValue([
      mockHistory('1', 'v-1'),
      mockHistory('2', 'v-2'),
    ]);

    const res = (await service.viewWatchHistory('u-user-1')) as any[];

    expect(res).toHaveLength(2);
    expect(res[0].videoId).toBe('v-1');
    expect(res[1].videoId).toBe('v-2');
    expect(watchHistoryRepo.find).toHaveBeenCalledWith({
      where: { userId: 'u-user-1' },
      relations: { video: true },
      order: { watchedAt: 'DESC' },
    });
  });

  it('should return paginated Page<WatchVideoRes> when pageReq is provided', async () => {
    const pageReq: PageReq = { page: 1, size: 10 };
    watchHistoryRepo.findAndCount.mockResolvedValue([
      [mockHistory('1', 'v-1')],
      1,
    ]);

    const res = (await service.viewWatchHistory('u-user-1', pageReq)) as any;

    expect(res.data).toHaveLength(1);
    expect(res.total).toBe(1);
    expect(res.req).toEqual(pageReq);
    expect(watchHistoryRepo.findAndCount).toHaveBeenCalledWith({
      where: { userId: 'u-user-1' },
      relations: { video: true },
      order: { watchedAt: 'DESC' },
      skip: 0,
      take: 10,
    });
  });

  describe('recordWatch', () => {
    it('inserts a new watch history entry when none exists', async () => {
      watchHistoryRepo.findOne.mockResolvedValue(null);

      await service.recordWatch('u-user-1', 'v-1');

      expect(watchHistoryRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u-user-1',
          videoId: 'v-1',
          watchedSeconds: 0,
        }),
      );
    });

    it('updates watchedAt when watch history already exists', async () => {
      const existing = WatchHistory.create(
        'h-1',
        'u-user-1',
        'v-1',
        45,
        new Date('2026-01-01T00:00:00.000Z'),
      );
      watchHistoryRepo.findOne.mockResolvedValue(existing);

      await service.recordWatch('u-user-1', 'v-1');

      expect(existing.watchedAt.getTime()).toBeGreaterThan(
        new Date('2026-01-01T00:00:00.000Z').getTime(),
      );
      expect(watchHistoryRepo.save).toHaveBeenCalledWith(existing);
    });

    it('does not throw when repository save fails', async () => {
      watchHistoryRepo.findOne.mockRejectedValue(new Error('DB busy'));

      await expect(
        service.recordWatch('u-user-1', 'v-1'),
      ).resolves.toBeUndefined();
    });
  });

  describe('removeFromWatchHistory', () => {
    it('deletes the watch history entry scoped to userId and videoId', async () => {
      await service.removeFromWatchHistory('u-user-1', 'v-1');

      expect(watchHistoryRepo.delete).toHaveBeenCalledWith({
        userId: 'u-user-1',
        videoId: 'v-1',
      });
    });

    it('skips delete when userId or videoId is empty', async () => {
      await service.removeFromWatchHistory('', 'v-1');
      await service.removeFromWatchHistory('u-user-1', '');

      expect(watchHistoryRepo.delete).not.toHaveBeenCalled();
    });
  });

  describe('clearWatchHistory', () => {
    it('deletes all watch history entries for userId', async () => {
      await service.clearWatchHistory('u-user-1');

      expect(watchHistoryRepo.delete).toHaveBeenCalledWith({
        userId: 'u-user-1',
      });
    });

    it('skips delete when userId is empty', async () => {
      await service.clearWatchHistory('');

      expect(watchHistoryRepo.delete).not.toHaveBeenCalled();
    });
  });

  describe('presigned thumbnails in viewWatchHistory', () => {
    it('presigns non-HTTP thumbnail keys via StorageContract and leaves https URLs untouched', async () => {
      const getPresignedSpy = vi.fn(
        MockStorageContract.getPresignedDownloadUrl,
      );
      const storageService = new WatchHistoryService(watchHistoryRepo, {
        ...MockStorageContract,
        getPresignedDownloadUrl: getPresignedSpy,
      });

      const s3Video = Video.create(
        'v-s3',
        'u-creator-1',
        'Desc',
        'S3 Video',
        'videos/v-s3/thumb.jpg',
        'videos/v-s3/master.m3u8',
        10,
        VideoConfig.create(VideoVisibility.PUBLIC, true),
        1,
        0,
      );
      const h1 = WatchHistory.create('h-1', 'u-user-1', 'v-s3', 10);
      h1.video = s3Video;
      const h2 = mockHistory('2', 'v-http');

      watchHistoryRepo.findAndCount.mockResolvedValue([[h1, h2], 2]);
      const pageRes = (await storageService.viewWatchHistory('u-user-1', {
        page: 1,
        size: 10,
      })) as any;

      expect(getPresignedSpy).toHaveBeenCalledTimes(1);
      expect(getPresignedSpy).toHaveBeenCalledWith('videos/v-s3/thumb.jpg');
      expect(pageRes.data[0].thumbnail).toBe(
        'https://mock-storage.local/videos/v-s3/thumb.jpg?expires=3600',
      );
      expect(pageRes.data[1].thumbnail).toBe('https://thumb-v-http.jpg');

      watchHistoryRepo.find.mockResolvedValue([h1]);
      const listRes = (await storageService.viewWatchHistory(
        'u-user-1',
      )) as any[];
      expect(listRes[0].thumbnail).toBe(
        'https://mock-storage.local/videos/v-s3/thumb.jpg?expires=3600',
      );
    });

    it('returns empty thumbnail when presign fails', async () => {
      const storageService = new WatchHistoryService(watchHistoryRepo, {
        ...MockStorageContract,
        getPresignedDownloadUrl: vi
          .fn()
          .mockRejectedValue(new Error('storage offline')),
      });

      const s3Video = Video.create(
        'v-s3',
        'u-creator-1',
        'Desc',
        'S3 Video',
        'videos/v-s3/thumb.jpg',
        'videos/v-s3/master.m3u8',
        10,
        VideoConfig.create(VideoVisibility.PUBLIC, true),
        1,
        0,
      );
      const h1 = WatchHistory.create('h-1', 'u-user-1', 'v-s3', 10);
      h1.video = s3Video;
      watchHistoryRepo.find.mockResolvedValue([h1]);

      const listRes = (await storageService.viewWatchHistory(
        'u-user-1',
      )) as any[];
      expect(listRes[0].thumbnail).toBe('');
    });
  });
});

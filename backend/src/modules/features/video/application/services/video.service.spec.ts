import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { VideoService } from './video.service';
import { Video } from '../../domain/entities/video.entity';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { VideoUpdatedEvent } from '../../domain/events/video-updated.event';
import { VideoDeletedEvent } from '../../domain/events/video-deleted.event';
import type {
  EventStreamServiceContract,
  OutboxRes,
  QueueServiceContract,
} from '../../../../core/messaging';
import { DeleteStorageEvent } from '../../../../core/storage';

describe('VideoService', () => {
  let service: VideoService;
  let videoRepo: any;
  let publishMock: ReturnType<typeof vi.fn>;
  let eventStreamService: EventStreamServiceContract;
  let queuePublishMock: ReturnType<typeof vi.fn>;
  let queueService: QueueServiceContract;
  let txRemoveMock: ReturnType<typeof vi.fn>;
  let mockEm: EntityManager;
  let dataSource: DataSource;

  const mockVideo = () =>
    Video.create(
      'v-101',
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
    };

    publishMock = vi
      .fn()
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
      .fn()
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

    it('should support execute() overload for update', async () => {
      const existing = mockVideo();
      videoRepo.findOne.mockResolvedValue(existing);

      const result = await service.execute('u-creator-1', 'v-101', {
        title: 'New via execute',
      });

      expect(result.title).toBe('New via execute');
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

      await service.deleteVideo('u-creator-1', 'v-101');

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(txRemoveMock).toHaveBeenCalledWith(existing);
      expect(queuePublishMock).toHaveBeenCalledWith(
        expect.objectContaining({
          storageIds: ['videos/v-101/'],
        }),
        undefined,
        mockEm,
      );
      expect(publishMock).toHaveBeenCalledWith(expect.any(VideoDeletedEvent));
    });

    it('should support execute() overload for delete', async () => {
      const existing = mockVideo();
      videoRepo.findOne.mockResolvedValue(existing);

      await service.execute('u-creator-1', 'v-101');
      expect(txRemoveMock).toHaveBeenCalledWith(existing);
      expect(queuePublishMock).toHaveBeenCalledWith(
        expect.objectContaining({
          storageIds: ['videos/v-101/'],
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
      const info = await service.getVideoBasicInfo('v-101');
      expect(info).toEqual({
        videoId: 'v-101',
        authorId: 'u-creator-1',
        isCommentsAllowed: true,
        isActive: true,
      });
    });

    it('isAuthorOfVideo checks owner correctly', async () => {
      videoRepo.findOne.mockResolvedValue(mockVideo());
      expect(await service.isAuthorOfVideo('v-101', 'u-creator-1')).toBe(true);
      expect(await service.isAuthorOfVideo('v-101', 'u-other')).toBe(false);
    });
  });
});

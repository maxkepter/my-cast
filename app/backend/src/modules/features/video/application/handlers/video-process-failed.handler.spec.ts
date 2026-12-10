import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { DeleteStorageEvent } from '../../../../core/storage';
import {
  type InboxServiceContract,
  type OutboxRes,
  type QueueServiceContract,
  TransportType,
} from '../../../../core/messaging';
import { Video } from '../../domain/entities/video.entity';
import { VideoProcessFailureStage } from '../../domain/enums/video-process-failure-stage.enum';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import { VideoConfig } from '../../domain/value-objects/video-config.vo';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';
import { VideoProcessFailedConsumer } from '../../infra/listeners/video-process-failed.consumer';
import { VideoStatusStreamService } from '../services/video-status-stream.service';
import { VideoProcessFailedHandler } from './video-process-failed.handler';

describe('VideoProcessFailedHandler & VideoProcessFailedConsumer', () => {
  let handler: VideoProcessFailedHandler;
  let consumer: VideoProcessFailedConsumer;
  let videoRepo: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let qb: {
    update: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    andWhere: ReturnType<typeof vi.fn>;
    execute: ReturnType<typeof vi.fn>;
  };
  let mockEm: EntityManager;
  let dataSource: DataSource;
  let queueService: QueueServiceContract;
  let streamService: VideoStatusStreamService;
  let emitStatusSpy: ReturnType<typeof vi.spyOn>;
  let inboxService: InboxServiceContract;

  const makeVideo = (status: VideoStatus, thumbnail = 'videos/v-1/thumb.jpg') =>
    Video.create(
      '11111111-1111-4111-8111-111111111111',
      'creator-1',
      'desc',
      'title',
      thumbnail,
      'videos/11111111-1111-4111-8111-111111111111/video.mp4',
      0,
      VideoConfig.create(VideoVisibility.PUBLIC, true),
      0,
      0,
      status,
    );

  beforeEach(() => {
    qb = {
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    videoRepo = {
      findOne: vi.fn(),
    };

    mockEm = {
      getRepository: vi.fn().mockReturnValue({
        createQueryBuilder: vi.fn().mockReturnValue(qb),
      }),
    } as unknown as EntityManager;

    dataSource = {
      transaction: vi.fn(async (cb: (em: EntityManager) => Promise<unknown>) =>
        cb(mockEm),
      ),
    } as unknown as DataSource;

    queueService = {
      publish: vi.fn().mockResolvedValue([
        {
          id: 'outbox-1',
          eventId: 'evt-1',
          eventType: DeleteStorageEvent.EVENT_NAME,
        } as OutboxRes,
      ]),
      publishMany: vi.fn().mockResolvedValue([]),
    };

    streamService = new VideoStatusStreamService();
    emitStatusSpy = vi.spyOn(streamService, 'emitStatus');

    handler = new VideoProcessFailedHandler(
      videoRepo as unknown as Repository<Video>,
      queueService,
      dataSource,
      streamService,
    );

    inboxService = {
      claimForExecution: vi.fn(),
      tryInsert: vi.fn().mockResolvedValue(true),
      findByEventAndConsumer: vi.fn().mockResolvedValue(null),
      markAsProcessed: vi.fn().mockResolvedValue(true),
      markAsFailed: vi.fn().mockResolvedValue(true),
      deleteProcessedBefore: vi.fn().mockResolvedValue(0),
      executeOnce: vi.fn(async (_req, data, h) => {
        await h.handle(data);
        return true;
      }),
      claimWithLease: vi.fn(),
      renewLease: vi.fn().mockResolvedValue(true),
      verifyAttempt: vi.fn().mockResolvedValue(true),
      markFailedReleaseLease: vi.fn().mockResolvedValue(true),
      markExhausted: vi.fn().mockResolvedValue(true),
      completeWithOutbox: vi.fn().mockResolvedValue(true),
      failTerminalWithOutbox: vi.fn().mockResolvedValue(true),
    };

    consumer = new VideoProcessFailedConsumer(handler, inboxService);
  });

  describe('VideoProcessFailedHandler', () => {
    it('skips safely when video does not exist', async () => {
      videoRepo.findOne.mockResolvedValue(null);

      await handler.handle(
        new VideoProcessFailedEvent(
          '11111111-1111-4111-8111-111111111111',
          'Missing video',
        ),
      );

      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(queueService.publish).not.toHaveBeenCalled();
      expect(emitStatusSpy).not.toHaveBeenCalled();
    });

    it.each([VideoStatus.PROCESSED, VideoStatus.FAILED])(
      'ignores failure event if video is already terminal %s',
      async (status) => {
        videoRepo.findOne.mockResolvedValue(makeVideo(status));

        await handler.handle(
          new VideoProcessFailedEvent(
            '11111111-1111-4111-8111-111111111111',
            'Late failure',
          ),
        );

        expect(dataSource.transaction).not.toHaveBeenCalled();
        expect(queueService.publish).not.toHaveBeenCalled();
        expect(emitStatusSpy).not.toHaveBeenCalled();
      },
    );

    it.each([
      VideoProcessFailureStage.TRANSCODE,
      VideoProcessFailureStage.UPLOAD,
      VideoProcessFailureStage.DLQ,
    ])(
      'atomically marks video FAILED, publishes DeleteStorageEvent for whole folder in same TX, and emits SSE for stage=%s',
      async (stage) => {
        const video = makeVideo(VideoStatus.PROCESSING);
        videoRepo.findOne.mockResolvedValue(video);

        qb.execute.mockImplementationOnce(async () => {
          expect(emitStatusSpy).not.toHaveBeenCalled();
          return { affected: 1 };
        });

        await handler.handle(
          new VideoProcessFailedEvent(
            video.videoId,
            'Corrupted video stream',
            'creator-1',
            video.videoFile,
            'INVALID_MEDIA',
            stage,
          ),
        );

        expect(dataSource.transaction).toHaveBeenCalledTimes(1);
        expect(qb.set).toHaveBeenCalledWith({
          videoStatus: VideoStatus.FAILED,
          failureReason: 'Corrupted video stream',
        });
        expect(qb.andWhere).toHaveBeenCalledWith(
          '"videoStatus" IN (:...allowedStatuses)',
          { allowedStatuses: [VideoStatus.UPLOADED, VideoStatus.PROCESSING] },
        );
        expect(queueService.publish).toHaveBeenCalledWith(
          expect.objectContaining({
            storageIds: [VideoStorageKeys.for(video.videoId).folderKey],
          }),
          undefined,
          mockEm,
        );
        expect(emitStatusSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            videoId: video.videoId,
            status: VideoStatus.FAILED,
            event: 'failed',
            reason: 'Corrupted video stream',
            errorCode: 'INVALID_MEDIA',
          }),
        );
      },
    );

    it('skips DeleteStorageEvent and SSE when concurrent transition wins race (affected=0)', async () => {
      const video = makeVideo(VideoStatus.PROCESSING);
      videoRepo.findOne.mockResolvedValue(video);
      qb.execute.mockResolvedValueOnce({ affected: 0 });

      await handler.handle(
        new VideoProcessFailedEvent(video.videoId, 'Late failure'),
      );

      expect(queueService.publish).not.toHaveBeenCalled();
      expect(emitStatusSpy).not.toHaveBeenCalled();
    });
  });

  describe('VideoProcessFailedConsumer', () => {
    it('executes via INBOX_SERVICE.executeOnce with REDIS_STREAM metadata', async () => {
      const video = makeVideo(VideoStatus.PROCESSING, '');
      videoRepo.findOne.mockResolvedValue(video);
      const eventId = '22222222-2222-4222-8222-222222222222';

      await consumer.handleVideoProcessFailed({
        id: eventId,
        videoId: video.videoId,
        reason: 'Unsupported audio track',
        errorCode: 'PROBE_FAILED',
        stage: 'TRANSCODE',
        occurredAt: '2026-11-27T09:00:00.000Z',
      });

      expect(inboxService.executeOnce).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId,
          consumer: 'VideoProcessFailedConsumer',
          eventType: VideoProcessFailedEvent.EVENT_NAME,
          transport: TransportType.REDIS_STREAM,
          source: VideoProcessFailedEvent.EVENT_NAME,
        }),
        expect.objectContaining({
          videoId: video.videoId,
          reason: 'Unsupported audio track',
          errorCode: 'PROBE_FAILED',
          stage: 'TRANSCODE',
        }),
        handler,
      );
      expect(qb.execute).toHaveBeenCalled();
    });

    it('skips duplicate deliveries when INBOX_SERVICE.executeOnce returns false', async () => {
      vi.mocked(inboxService.executeOnce).mockResolvedValueOnce(false);

      await consumer.handleVideoProcessFailed({
        id: '33333333-3333-4333-8333-333333333333',
        videoId: '11111111-1111-4111-8111-111111111111',
        reason: 'Duplicate failure',
      });

      expect(videoRepo.findOne).not.toHaveBeenCalled();
      expect(emitStatusSpy).not.toHaveBeenCalled();
    });

    it('ignores message without videoId without calling inboxService', async () => {
      await consumer.handleVideoProcessFailed({
        reason: 'Missing videoId',
      });

      expect(inboxService.executeOnce).not.toHaveBeenCalled();
    });
  });
});

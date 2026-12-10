import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { EventHandler } from '../../../../../common/application/event/event-handler.interface';
import {
  QUEUE_SERVICE,
  QueueServiceContract,
} from '../../../../core/messaging';
import { DeleteStorageEvent } from '../../../../core/storage';
import { Video } from '../../domain/entities/video.entity';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoProcessFailedEvent } from '../../domain/events/video-process-failed.event';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';
import { VideoStatusStreamService } from '../services/video-status-stream.service';

@Injectable()
export class VideoProcessFailedHandler implements EventHandler<VideoProcessFailedEvent> {
  private readonly logger = new Logger(VideoProcessFailedHandler.name);

  constructor(
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    @Inject(QUEUE_SERVICE)
    private readonly queueService: QueueServiceContract,
    private readonly dataSource: DataSource,
    private readonly videoStatusStreamService: VideoStatusStreamService,
  ) {}

  async handle(event: VideoProcessFailedEvent): Promise<void> {
    const video = await this.videoRepo.findOne({
      where: { videoId: event.videoId },
    });
    if (!video) {
      this.logger.warn(
        `Received ${VideoProcessFailedEvent.EVENT_NAME} for unknown videoId=${event.videoId}; skipping.`,
      );
      return;
    }

    if (
      (event.authorId && event.authorId !== video.authorId) ||
      (event.videoKey && event.videoKey !== video.videoFile)
    ) {
      this.logger.warn(
        `Rejected ${VideoProcessFailedEvent.EVENT_NAME} for videoId=${event.videoId}: authorId or videoKey mismatch.`,
      );
      return;
    }

    if (
      video.videoStatus === VideoStatus.PROCESSED ||
      video.videoStatus === VideoStatus.FAILED
    ) {
      this.logger.warn(
        `Ignoring ${VideoProcessFailedEvent.EVENT_NAME} for already ${video.videoStatus} videoId=${event.videoId}.`,
      );
      return;
    }

    const reason = event.reason?.trim() || 'Video processing failed';
    const videoKeys = VideoStorageKeys.for(video.videoId);

    const updated = await this.dataSource.transaction(async (em) => {
      const result = await em
        .getRepository(Video)
        .createQueryBuilder()
        .update(Video)
        .set({
          videoStatus: VideoStatus.FAILED,
          failureReason: reason,
        })
        .where('"videoId" = :videoId', { videoId: event.videoId })
        .andWhere('"authorId" = :authorId', { authorId: video.authorId })
        .andWhere('"videoFile" = :videoKey', { videoKey: video.videoFile })
        .andWhere('"videoStatus" IN (:...allowedStatuses)', {
          allowedStatuses: [VideoStatus.UPLOADED, VideoStatus.PROCESSING],
        })
        .execute();

      if (!result.affected) {
        return false;
      }

      await this.queueService.publish(
        new DeleteStorageEvent([videoKeys.folderKey]),
        undefined,
        em,
      );

      return true;
    });

    if (!updated) {
      this.logger.warn(
        `Skipped ${VideoProcessFailedEvent.EVENT_NAME} for videoId=${event.videoId}: concurrent update transitioned state.`,
      );
      return;
    }

    this.videoStatusStreamService.emitStatus({
      videoId: video.videoId,
      status: VideoStatus.FAILED,
      event: 'failed',
      reason,
      message: reason,
      errorCode: event.errorCode ?? null,
      updatedAt: new Date().toISOString(),
    });
  }
}

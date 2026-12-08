import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, SelectQueryBuilder } from 'typeorm';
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
import { UpdateVideoReq } from '../../dtos/req.dto';
import { VideoConfigRes, VideoRes } from '../../dtos/res.dto';
import { UpdateVideoUseCase } from '../usecases/update-video.usecase';
import { DeleteVideoUseCase } from '../usecases/delete-video.usecase';
import {
  RecommendedVideoCandidate,
  VideoBasicInfo,
  VideoQueryContract,
} from '../../contracts/video-query.contract';
import {
  EVENT_STREAM_SERVICE,
  EventStreamServiceContract,
  QUEUE_SERVICE,
  QueueServiceContract,
} from '../../../../core/messaging';
import {
  DeleteStorageEvent,
  STORAGE_CONTRACT,
  StorageContract,
} from '../../../../core/storage';

@Injectable()
export class VideoService
  implements UpdateVideoUseCase, DeleteVideoUseCase, VideoQueryContract
{
  private readonly logger = new Logger(VideoService.name);
  private readonly playbackPolicy: VideoPlaybackPolicy;

  constructor(
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    @Inject(EVENT_STREAM_SERVICE)
    private readonly eventStreamService: EventStreamServiceContract,
    @Inject(QUEUE_SERVICE)
    private readonly queueService: QueueServiceContract,
    private readonly dataSource: DataSource,
    @Optional()
    @InjectRepository(WatchHistory)
    private readonly watchHistoryRepo?: Repository<WatchHistory>,
    @Optional()
    @Inject(STORAGE_CONTRACT)
    private readonly storage?: StorageContract,
    @Optional()
    playbackPolicy?: VideoPlaybackPolicy,
  ) {
    this.playbackPolicy = playbackPolicy ?? new VideoPlaybackPolicy();
  }

  execute(
    authorId: string,
    videoId: string,
    req: UpdateVideoReq,
  ): Promise<VideoRes>;
  execute(authorId: string, videoId: string): Promise<void>;
  async execute(
    authorId: string,
    videoId: string,
    req?: UpdateVideoReq,
  ): Promise<VideoRes | void> {
    if (req) {
      return this.updateVideo(authorId, videoId, req);
    }
    return this.deleteVideo(authorId, videoId);
  }

  async updateVideo(
    authorId: string,
    videoId: string,
    req: UpdateVideoReq,
  ): Promise<VideoRes> {
    const video = await this.videoRepo.findOne({ where: { videoId } });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    if (video.authorId !== authorId) {
      throw new ForbiddenException('You are not the owner of this video');
    }

    const currentVisibility =
      req.visibility ?? video.config?.visibility ?? VideoVisibility.PUBLIC;
    const currentScheduleAt =
      req.scheduleAt !== undefined ? req.scheduleAt : video.config?.scheduledAt;

    if (currentVisibility === VideoVisibility.SCHEDULED && !currentScheduleAt) {
      throw new BadRequestException(
        'scheduleAt is required when visibility is SCHEDULED',
      );
    }

    if (currentVisibility !== VideoVisibility.SCHEDULED && req.scheduleAt) {
      throw new BadRequestException(
        'scheduleAt is only allowed when visibility is SCHEDULED',
      );
    }

    if (req.title !== undefined) {
      video.title = req.title;
    }
    if (req.description !== undefined) {
      video.description = req.description;
    }

    const allowComments =
      req.allowComments !== undefined
        ? req.allowComments
        : (video.config?.allowComments ?? true);

    video.config = VideoConfig.create(
      currentVisibility,
      allowComments,
      currentScheduleAt,
    );

    const saved = await this.videoRepo.save(video);
    await this.eventStreamService.publish(
      new VideoUpdatedEvent(saved.videoId, authorId),
    );

    return VideoRes.of(
      saved.videoId,
      saved.authorId,
      saved.description,
      saved.title,
      saved.thumbnail,
      saved.videoFile,
      saved.views,
      VideoConfigRes.of(
        saved.config.visibility,
        saved.config.allowComments,
        saved.config.scheduledAt,
      ),
      saved.likesCount,
      saved.sharesCount,
    );
  }

  async deleteVideo(authorId: string, videoId: string): Promise<void> {
    const video = await this.videoRepo.findOne({ where: { videoId } });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    if (video.authorId !== authorId) {
      throw new ForbiddenException('You are not the owner of this video');
    }

    const videoKeys = VideoStorageKeys.for(videoId);
    await this.dataSource.transaction(async (em) => {
      await em.getRepository(Video).remove(video);
      await this.queueService.publish(
        new DeleteStorageEvent([videoKeys.folderKey]),
        undefined,
        em,
      );
    });
    await this.eventStreamService.publish(
      new VideoDeletedEvent(videoId, authorId),
    );
  }

  async getVideoBasicInfo(videoId: string): Promise<VideoBasicInfo | null> {
    const video = await this.videoRepo.findOne({ where: { videoId } });
    if (!video) {
      return null;
    }
    return {
      videoId: video.videoId,
      authorId: video.authorId,
      isCommentsAllowed: video.config?.allowComments ?? true,
      isActive: true,
    };
  }

  async isAuthorOfVideo(videoId: string, userId: string): Promise<boolean> {
    const video = await this.videoRepo.findOne({ where: { videoId } });
    if (!video) {
      return false;
    }
    return video.authorId === userId;
  }

  async getTrendingVideosLast7Days(params: {
    limit: number;
    authorId?: string;
    excludeVideoIds?: string[];
  }): Promise<RecommendedVideoCandidate[]> {
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    if (limit === 0) {
      return [];
    }

    const now = new Date();
    const sinceDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6),
    )
      .toISOString()
      .slice(0, 10);

    const qb = this.videoRepo
      .createQueryBuilder('v')
      .leftJoin(
        VideoDailyView,
        'vdv',
        'vdv.videoId = v.videoId AND vdv.viewDate >= :sinceDate',
        { sinceDate },
      )
      .addSelect('COALESCE(SUM(vdv.views), 0)', 'views7d');

    this.applyPublicRecommendationFilter(qb, now);

    if (params.authorId) {
      qb.andWhere('v.authorId = :authorId', { authorId: params.authorId });
    }

    const excludeIds = Array.from(
      new Set((params.excludeVideoIds ?? []).filter(Boolean)),
    );
    if (excludeIds.length > 0) {
      qb.andWhere('v.videoId NOT IN (:...excludeIds)', { excludeIds });
    }

    qb.groupBy('v.videoId')
      .orderBy('COALESCE(SUM(vdv.views), 0)', 'DESC')
      .addOrderBy('v.views', 'DESC')
      .addOrderBy('v.createdAt', 'DESC')
      .limit(limit);

    const { entities, raw } = await qb.getRawAndEntities();

    return Promise.all(
      entities.map((video, index) => {
        const rawRow =
          raw.find((r) => (r.v_videoId ?? r.videoId) === video.videoId) ??
          raw[index];
        const views7d = Number(rawRow?.views7d ?? 0);
        return this.toRecommendedCandidate(video, views7d);
      }),
    );
  }

  async getLatestVideosByAuthors(params: {
    authorIds: string[];
    limit: number;
    excludeVideoIds?: string[];
  }): Promise<RecommendedVideoCandidate[]> {
    const uniqueAuthorIds = Array.from(
      new Set((params.authorIds ?? []).filter(Boolean)),
    );
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    if (uniqueAuthorIds.length === 0 || limit === 0) {
      return [];
    }

    const now = new Date();
    const qb = this.videoRepo.createQueryBuilder('v');
    this.applyPublicRecommendationFilter(qb, now);
    qb.andWhere('v.authorId IN (:...authorIds)', {
      authorIds: uniqueAuthorIds,
    });

    const excludeIds = Array.from(
      new Set((params.excludeVideoIds ?? []).filter(Boolean)),
    );
    if (excludeIds.length > 0) {
      qb.andWhere('v.videoId NOT IN (:...excludeIds)', { excludeIds });
    }

    qb.orderBy('v.createdAt', 'DESC').limit(limit);

    const videos = await qb.getMany();
    return Promise.all(
      videos.map((video) => this.toRecommendedCandidate(video, 0)),
    );
  }

  async getRecentWatchHistoryVideos(params: {
    userId: string;
    limit: number;
  }): Promise<RecommendedVideoCandidate[]> {
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    if (!params.userId || limit === 0 || !this.watchHistoryRepo) {
      return [];
    }

    const histories = await this.watchHistoryRepo.find({
      where: { userId: params.userId },
      relations: { video: true },
      order: { watchedAt: 'DESC' },
      take: Math.max(limit * 3, 30),
    });

    const now = new Date();
    const visibleHistories = histories
      .filter((history) =>
        this.playbackPolicy.canIncludeInPlaylistView(
          history.video,
          params.userId,
          now,
        ),
      )
      .slice(0, limit);

    return Promise.all(
      visibleHistories.map((history) =>
        this.toRecommendedCandidate(history.video!, 0, history.watchedAt),
      ),
    );
  }

  private applyPublicRecommendationFilter(
    qb: SelectQueryBuilder<Video>,
    now: Date,
  ): void {
    qb.where('v.videoStatus = :processedStatus', {
      processedStatus: VideoStatus.PROCESSED,
    }).andWhere(
      '(v."visibility" = :publicVisibility OR (v."visibility" = :scheduledVisibility AND v."scheduledAt" IS NOT NULL AND v."scheduledAt" <= :now))',
      {
        publicVisibility: VideoVisibility.PUBLIC,
        scheduledVisibility: VideoVisibility.SCHEDULED,
        now,
      },
    );
  }

  private async toRecommendedCandidate(
    video: Video,
    views7d: number,
    watchedAt?: Date | null,
  ): Promise<RecommendedVideoCandidate> {
    const thumbnailUrl = await this.presignPublicThumbnail(
      video.thumbnail || video.processingMetadata?.thumbnailKey,
    );
    return {
      videoId: video.videoId,
      authorId: video.authorId,
      title: video.title,
      description: video.description ?? '',
      thumbnailUrl,
      views: Number(video.views ?? 0),
      views7d: Number(views7d ?? 0),
      likesCount: Number(video.likesCount ?? 0),
      sharesCount: Number(video.sharesCount ?? 0),
      durationSeconds: video.processingMetadata?.duration ?? null,
      createdAt: video.createdAt,
      ...(watchedAt !== undefined ? { watchedAt } : {}),
    };
  }

  private async presignPublicThumbnail(
    keyOrUrl?: string | null,
  ): Promise<string> {
    if (!keyOrUrl) {
      return '';
    }
    if (/^https?:\/\//i.test(keyOrUrl) || !this.storage) {
      return keyOrUrl;
    }
    try {
      const presigned =
        await this.storage.getPublicPresignedDownloadUrl(keyOrUrl);
      return presigned.url;
    } catch (error) {
      this.logger.warn(
        `Failed to presign video thumbnail key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return '';
    }
  }
}

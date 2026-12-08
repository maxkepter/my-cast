import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { STORAGE_CONTRACT, StorageContract } from '../../../../core/storage';
import {
  CHANNEL_QUERY_CONTRACT,
  ChannelQueryContract,
  ChannelSummary,
} from '../../../channel/contracts/channel-query.contract';
import { Video } from '../../domain/entities/video.entity';
import { VideoReaction } from '../../domain/entities/video-reaction.entity';
import { VideoShare } from '../../domain/entities/video-share.entity';
import { VideoReactionType } from '../../domain/enums/video-reaction-type.enum';
import { SharePlatform } from '../../domain/enums/share-platform.enum';
import { VideoLikedEvent } from '../../domain/events/video-liked.event';
import { VideoUnlikedEvent } from '../../domain/events/video-unliked.event';
import { VideoSharedEvent } from '../../domain/events/video-shared.event';
import { ShareVideoReqDto, ToggleVideoLikeReqDto } from '../../dtos/req.dto';
import {
  LikedVideoItemRes,
  PaginatedLikedVideosRes,
  ShareVideoResDto,
  VideoLikeResDto,
} from '../../dtos/res.dto';
import { ToggleVideoLikeUseCase } from '../usecases/toggle-video-like.usecase';
import { GetVideoReactionStatusUseCase } from '../usecases/get-video-reaction-status.usecase';
import { ShareVideoUseCase } from '../usecases/share-video.usecase';
import {
  EVENT_STREAM_SERVICE,
  EventStreamServiceContract,
} from '../../../../core/messaging';
import {
  USER_BLOCK_QUERY_CONTRACT,
  UserBlockQueryContract,
} from '../../../interaction/contracts/user-block-query.contract';

@Injectable()
export class VideoInteractionService
  implements
    ToggleVideoLikeUseCase,
    GetVideoReactionStatusUseCase,
    ShareVideoUseCase
{
  private readonly logger = new Logger(VideoInteractionService.name);

  constructor(
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    @InjectRepository(VideoReaction)
    private readonly reactionRepo: Repository<VideoReaction>,
    @InjectRepository(VideoShare)
    private readonly shareRepo: Repository<VideoShare>,
    @Inject(EVENT_STREAM_SERVICE)
    private readonly eventStreamService: EventStreamServiceContract,
    @Optional()
    @Inject(USER_BLOCK_QUERY_CONTRACT)
    private readonly userBlockQuery?: UserBlockQueryContract,
    @Optional()
    @Inject(STORAGE_CONTRACT)
    private readonly storage?: StorageContract,
    @Optional()
    @Inject(CHANNEL_QUERY_CONTRACT)
    private readonly channelQuery?: ChannelQueryContract,
  ) {}

  execute(userId: string, req: ToggleVideoLikeReqDto): Promise<VideoLikeResDto>;
  execute(videoId: string, userId?: string | null): Promise<VideoLikeResDto>;
  execute(
    req: ShareVideoReqDto,
    userId?: string | null,
  ): Promise<ShareVideoResDto>;
  async execute(
    arg1: string | ShareVideoReqDto,
    arg2?: ToggleVideoLikeReqDto | string | null,
  ): Promise<VideoLikeResDto | ShareVideoResDto> {
    if (typeof arg1 === 'object' && arg1 !== null) {
      return this.shareVideo(arg1, (arg2 as string | null) ?? null);
    }

    if (
      typeof arg1 === 'string' &&
      typeof arg2 === 'object' &&
      arg2 !== null &&
      'videoId' in arg2
    ) {
      return this.toggleLike(arg1, arg2);
    }

    return this.getReactionStatus(arg1, (arg2 as string | null) ?? null);
  }

  async toggleLike(
    userId: string,
    req: ToggleVideoLikeReqDto,
  ): Promise<VideoLikeResDto> {
    const video = await this.videoRepo.findOne({
      where: { videoId: req.videoId },
    });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    await this.assertNotBlocked(video.authorId, userId);

    const existingReaction = await this.reactionRepo.findOne({
      where: { videoId: req.videoId, userId },
    });

    if (existingReaction) {
      await this.reactionRepo.remove(existingReaction);
      video.decrementLikes();
      await this.videoRepo.save(video);
      await this.eventStreamService.publish(
        new VideoUnlikedEvent(video.videoId, userId),
      );
      return VideoLikeResDto.of(video.videoId, false, video.likesCount);
    }

    const newReaction = VideoReaction.create(
      req.videoId,
      userId,
      VideoReactionType.LIKE,
    );
    await this.reactionRepo.save(newReaction);
    video.incrementLikes();
    await this.videoRepo.save(video);
    await this.eventStreamService.publish(
      new VideoLikedEvent(video.videoId, userId),
    );

    return VideoLikeResDto.of(video.videoId, true, video.likesCount);
  }

  async getReactionStatus(
    videoId: string,
    userId?: string | null,
  ): Promise<VideoLikeResDto> {
    const video = await this.videoRepo.findOne({ where: { videoId } });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    await this.assertNotBlocked(video.authorId, userId);

    let isLiked = false;
    if (userId) {
      const reaction = await this.reactionRepo.findOne({
        where: { videoId, userId },
      });
      isLiked = !!reaction;
    }

    return VideoLikeResDto.of(video.videoId, isLiked, video.likesCount);
  }

  async shareVideo(
    req: ShareVideoReqDto,
    userId?: string | null,
  ): Promise<ShareVideoResDto> {
    const video = await this.videoRepo.findOne({
      where: { videoId: req.videoId },
    });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    await this.assertNotBlocked(video.authorId, userId);

    const platform = req.platform ?? SharePlatform.DIRECT_LINK;
    const share = VideoShare.create(req.videoId, userId ?? null, platform);
    await this.shareRepo.save(share);

    video.incrementShares();
    await this.videoRepo.save(video);

    await this.eventStreamService.publish(
      new VideoSharedEvent(video.videoId, userId ?? null, platform),
    );

    const shareUrl = `https://mycast.tv/watch/${video.videoId}?ref=share`;
    const embedCode = `<iframe src="https://mycast.tv/embed/${video.videoId}" width="100%" height="480" frameborder="0" allowfullscreen></iframe>`;

    return ShareVideoResDto.of(
      video.videoId,
      shareUrl,
      video.sharesCount,
      embedCode,
    );
  }

  async getMyLikedVideos(
    userId: string,
    page = 1,
    size = 12,
  ): Promise<PaginatedLikedVideosRes> {
    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const safeSize = Math.min(50, Math.max(1, Math.floor(Number(size) || 12)));

    const [reactions, total] = await this.reactionRepo
      .createQueryBuilder('r')
      .innerJoinAndMapOne('r.video', Video, 'v', 'v.videoId = r.videoId')
      .where('r.userId = :userId', { userId })
      .andWhere('r.type = :type', { type: VideoReactionType.LIKE })
      .orderBy('r.createdAt', 'DESC')
      .skip((safePage - 1) * safeSize)
      .take(safeSize)
      .getManyAndCount();

    const itemsWithVideo = reactions.filter(
      (r): r is VideoReaction & { video: Video } =>
        !!(r as VideoReaction & { video?: Video }).video,
    );

    const ownerIds = Array.from(
      new Set(itemsWithVideo.map((r) => r.video.authorId).filter(Boolean)),
    );
    const channelMap = new Map<string, ChannelSummary>();
    if (this.channelQuery && ownerIds.length > 0) {
      try {
        const channels = await this.channelQuery.getChannelsByOwnerIds(ownerIds);
        for (const ch of channels) {
          channelMap.set(ch.ownerId, ch);
        }
      } catch (error) {
        this.logger.warn(
          `Failed to batch-hydrate channels for liked videos: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    const data: LikedVideoItemRes[] = await Promise.all(
      itemsWithVideo.map(async (r) => {
        const v = r.video;
        const thumbnail = await this.presignThumbnail(
          v.thumbnail || v.processingMetadata?.thumbnailKey,
        );
        const ch = channelMap.get(v.authorId);
        return {
          videoId: v.videoId,
          authorId: v.authorId,
          title: v.title,
          description: v.description,
          thumbnail,
          views: Number(v.views ?? 0),
          likesCount: Number(v.likesCount ?? 0),
          sharesCount: Number(v.sharesCount ?? 0),
          duration: v.processingMetadata?.duration ?? null,
          createdAt: v.createdAt,
          likedAt: r.createdAt,
          ...(ch
            ? {
                channel: {
                  channelId: ch.channelId,
                  ownerId: ch.ownerId,
                  name: ch.name,
                  handle: ch.handle,
                  avatarUrl: ch.avatarUrl,
                },
              }
            : {}),
        };
      }),
    );

    return PaginatedLikedVideosRes.of(data, total, safePage, safeSize);
  }

  private async presignThumbnail(keyOrUrl?: string | null): Promise<string> {
    if (!keyOrUrl) {
      return '';
    }
    if (/^https?:\/\//i.test(keyOrUrl) || !this.storage) {
      return keyOrUrl;
    }
    try {
      const presigned = await this.storage.getPresignedDownloadUrl(keyOrUrl);
      return presigned.url;
    } catch (error) {
      this.logger.warn(
        `Failed to presign liked video thumbnail key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return '';
    }
  }

  private async assertNotBlocked(
    authorId: string,
    userId?: string | null,
  ): Promise<void> {
    if (!this.userBlockQuery || !userId || authorId === userId) {
      return;
    }

    const isBlocked = await this.userBlockQuery.isUserBlocked(authorId, userId);
    if (isBlocked) {
      throw new ForbiddenException(
        'You are blocked from interacting with this channel',
      );
    }
  }
}

import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CACHE_SERVICE,
  CacheService,
} from '../../../../core/cache/application/interface/cache-service.interface';
import { STORAGE_CONTRACT, StorageContract } from '../../../../core/storage';
import {
  CHANNEL_QUERY_CONTRACT,
  ChannelQueryContract,
} from '../../../channel/contracts/channel-query.contract';
import { Video } from '../../domain/entities/video.entity';
import { VideoDailyView } from '../../domain/entities/video-daily-view.entity';
import { VideoPlaybackPolicy } from '../../domain/policies/video-playback.policy';
import { HlsManifestRewriter } from '../../domain/services/hls-manifest-rewriter';
import { VideoStorageKeys } from '../../domain/value-objects/video-storage-keys.vo';
import { WatchVideoChannelRes, WatchVideoRes } from '../../dtos/res.dto';
import { WatchVideoUseCase } from '../usecases/watch-video.usecase';
import { PlaybackTokenService } from './playback-token.service';
import { WatchHistoryService } from './watch-history.service';

const VIEW_COOLDOWN_TTL_SECONDS = 30;
const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
const DEFAULT_PRESIGN_TTL_SECONDS = 3600;

@Injectable()
export class VideoPlaybackService implements WatchVideoUseCase {
  private readonly logger = new Logger(VideoPlaybackService.name);
  private readonly presignTtlSeconds: number;

  constructor(
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    private readonly playbackPolicy: VideoPlaybackPolicy,
    private readonly hlsRewriter: HlsManifestRewriter,
    private readonly playbackTokenService: PlaybackTokenService,
    private readonly watchHistoryService: WatchHistoryService,
    @Inject(STORAGE_CONTRACT)
    private readonly storage: StorageContract,
    @Inject(CACHE_SERVICE)
    private readonly cache: CacheService,
    @Optional() configService?: ConfigService,
    @Optional()
    @InjectRepository(VideoDailyView)
    private readonly videoDailyViewRepo?: Repository<VideoDailyView>,
    @Optional()
    @Inject(CHANNEL_QUERY_CONTRACT)
    private readonly channelQuery?: ChannelQueryContract,
  ) {
    const rawTtl = Number(
      configService?.get<string | number>(
        'STORAGE_PRESIGN_DOWNLOAD_TTL_SECONDS',
      ) ??
        process.env.STORAGE_PRESIGN_DOWNLOAD_TTL_SECONDS ??
        DEFAULT_PRESIGN_TTL_SECONDS,
    );
    this.presignTtlSeconds =
      Number.isFinite(rawTtl) && rawTtl > 0
        ? Math.floor(rawTtl)
        : DEFAULT_PRESIGN_TTL_SECONDS;
  }

  async execute(
    videoId: string,
    userId?: string | null,
  ): Promise<WatchVideoRes> {
    return this.watchVideo(videoId, userId);
  }

  async watchVideo(
    videoId: string,
    viewerId?: string | null,
    clientIp?: string | null,
  ): Promise<WatchVideoRes> {
    const found = await this.videoRepo.findOne({ where: { videoId } });
    const video = this.playbackPolicy.assertCanWatch(found, viewerId);

    let effectiveViews = video.views ?? 0;
    const actorKey = viewerId || clientIp || 'anonymous';
    const cooldownKey = `video:view:cooldown:${videoId}:${actorKey}`;

    try {
      const hasCooldown = await this.cache.exists(cooldownKey);
      if (!hasCooldown) {
        await this.videoRepo.increment({ videoId }, 'views', 1);
        await this.cache.set(cooldownKey, '1', VIEW_COOLDOWN_TTL_SECONDS);
        effectiveViews += 1;
        await this.recordDailyView(videoId);
      }
    } catch (error) {
      this.logger.warn(
        `View cooldown cache error for videoId=${videoId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    if (viewerId) {
      await this.watchHistoryService.recordWatch(viewerId, videoId);
    }

    const pt = viewerId
      ? this.playbackTokenService.issueToken(videoId, viewerId)
      : null;
    const ptQuery = pt ? `?pt=${encodeURIComponent(pt)}` : '';

    const thumbnailUrl = await this.presignPublicAsset(
      video.thumbnail || video.processingMetadata?.thumbnailKey,
    );
    const previewUrl = video.processingMetadata?.previewKey
      ? await this.presignPublicAsset(video.processingMetadata.previewKey)
      : null;

    const hasExternalStaticVideo =
      !video.processingMetadata?.masterPlaylistKey &&
      typeof video.videoFile === 'string' &&
      /^https?:\/\//i.test(video.videoFile);

    const playbackUrl = hasExternalStaticVideo
      ? video.videoFile
      : `/api/videos/${videoId}/hls/master.m3u8${ptQuery}`;

    const storyboardVttUrl = video.processingMetadata?.storyboardVttKey
      ? `/api/videos/${videoId}/storyboard.vtt${ptQuery}`
      : null;

    let channel: WatchVideoChannelRes | undefined;
    if (this.channelQuery) {
      try {
        const ch = await this.channelQuery.getChannelDetailByOwnerId(
          video.authorId,
          viewerId,
        );
        if (ch) {
          channel = {
            channelId: ch.channelId,
            ownerId: ch.ownerId,
            name: ch.name,
            handle: ch.handle,
            avatarUrl: ch.avatarUrl,
            followersCount: ch.followersCount,
            isFollowedByViewer: ch.isFollowedByViewer,
          };
        }
      } catch (error) {
        this.logger.warn(
          `Failed to hydrate channel for videoId=${videoId}, authorId=${video.authorId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return WatchVideoRes.of(
      video.videoId,
      video.authorId,
      video.description,
      video.title,
      thumbnailUrl,
      playbackUrl,
      effectiveViews,
      video.likesCount,
      video.sharesCount,
      {
        storyboardVttUrl,
        previewUrl,
        renditions: video.processingMetadata?.renditions,
        duration: video.processingMetadata?.duration ?? null,
        width: video.processingMetadata?.width ?? null,
        height: video.processingMetadata?.height ?? null,
        visibility: video.config?.visibility,
        allowComments: video.config?.allowComments,
        scheduledAt: video.config?.scheduledAt ?? null,
        createdAt: video.createdAt,
        channel,
      },
    );
  }

  async getMasterManifest(
    videoId: string,
    viewerId?: string | null,
    pt?: string | null,
  ): Promise<string> {
    const keys = VideoStorageKeys.for(videoId);
    const found = await this.videoRepo.findOne({ where: { videoId } });
    const video = this.playbackPolicy.assertCanWatch(found, viewerId);

    const masterKey =
      video.processingMetadata?.masterPlaylistKey || keys.masterPlaylistKey();
    const rawM3u8 = await this.storage.readObjectText(
      masterKey,
      MAX_MANIFEST_BYTES,
    );

    const effectivePt =
      pt ||
      (viewerId
        ? this.playbackTokenService.issueToken(videoId, viewerId)
        : null);
    const ptQuery = effectivePt
      ? `?pt=${encodeURIComponent(effectivePt)}`
      : '';

    return this.hlsRewriter.rewriteMasterPlaylist(
      rawM3u8,
      (rendition) =>
        `/api/videos/${videoId}/hls/${encodeURIComponent(rendition)}/playlist.m3u8${ptQuery}`,
    );
  }

  async getRenditionManifest(
    videoId: string,
    rendition: string,
    viewerId?: string | null,
  ): Promise<string> {
    const keys = VideoStorageKeys.for(videoId);
    const playlistKey = keys.renditionPlaylistKey(rendition);
    const found = await this.videoRepo.findOne({ where: { videoId } });
    this.playbackPolicy.assertCanWatch(found, viewerId);

    const rawM3u8 = await this.storage.readObjectText(
      playlistKey,
      MAX_MANIFEST_BYTES,
    );

    const resolveKey = (uri: string) =>
      keys.resolveHlsSegmentKey(rendition, uri);
    const assetKeys = this.hlsRewriter.extractMediaPlaylistKeys(
      rawM3u8,
      resolveKey,
    );

    const urlMap =
      assetKeys.length > 0
        ? await this.storage.batchGetPublicPresignedDownloadUrls({
            folderKey: keys.folderKey,
            keys: assetKeys,
            expiresIn: this.presignTtlSeconds,
          })
        : {};

    return this.hlsRewriter.rewriteMediaPlaylist(rawM3u8, resolveKey, urlMap);
  }

  async getStoryboardVtt(
    videoId: string,
    viewerId?: string | null,
  ): Promise<string> {
    const keys = VideoStorageKeys.for(videoId);
    const found = await this.videoRepo.findOne({ where: { videoId } });
    const video = this.playbackPolicy.assertCanWatch(found, viewerId);

    const vttKey =
      video.processingMetadata?.storyboardVttKey || keys.storyboardVttKey();
    const rawVtt = await this.storage.readObjectText(
      vttKey,
      MAX_MANIFEST_BYTES,
    );

    const resolveKey = (fileName: string) =>
      keys.resolveStoryboardSpriteKey(fileName);
    const spriteKeys = this.hlsRewriter.extractWebVttSpriteKeys(
      rawVtt,
      resolveKey,
    );

    const urlMap =
      spriteKeys.length > 0
        ? await this.storage.batchGetPublicPresignedDownloadUrls({
            folderKey: keys.folderKey,
            keys: spriteKeys,
            expiresIn: this.presignTtlSeconds,
          })
        : {};

    return this.hlsRewriter.rewriteWebVtt(rawVtt, resolveKey, urlMap);
  }

  private async recordDailyView(videoId: string): Promise<void> {
    if (!this.videoDailyViewRepo) {
      return;
    }

    const viewDate = new Date().toISOString().slice(0, 10);
    try {
      await this.videoDailyViewRepo.query(
        `INSERT INTO video_daily_views ("videoId", "viewDate", "views", "updatedAt")
         VALUES ($1, $2, 1, NOW())
         ON CONFLICT ("videoId", "viewDate")
         DO UPDATE SET "views" = video_daily_views."views" + 1, "updatedAt" = NOW()`,
        [videoId, viewDate],
      );
    } catch (error) {
      this.logger.warn(
        `Failed to upsert video_daily_views for videoId=${videoId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async presignPublicAsset(
    keyOrUrl?: string | null,
  ): Promise<string> {
    if (!keyOrUrl) {
      return '';
    }
    if (/^https?:\/\//i.test(keyOrUrl)) {
      return keyOrUrl;
    }
    try {
      const presigned = await this.storage.getPublicPresignedDownloadUrl(
        keyOrUrl,
        this.presignTtlSeconds,
      );
      return presigned.url;
    } catch (error) {
      this.logger.warn(
        `Failed to presign public asset key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return '';
    }
  }
}

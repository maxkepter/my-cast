import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Page, PageReq } from '../../../../../common/dtos/page.dto';
import {
  EVENT_STREAM_SERVICE,
  EventStreamServiceContract,
} from '../../../../core/messaging';
import { STORAGE_CONTRACT, StorageContract } from '../../../../core/storage';
import { Playlist } from '../../domain/entities/playlist.entity';
import { Video } from '../../domain/entities/video.entity';
import { PlaylistVisibility } from '../../domain/enums/playlist-visibility.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { PlaylistCreatedEvent } from '../../domain/events/playlist-created.event';
import { PlaylistDeletedEvent } from '../../domain/events/playlist-deleted.event';
import { PlaylistUpdatedEvent } from '../../domain/events/playlist-updated.event';
import { VideoAddedToPlaylistEvent } from '../../domain/events/video-added-to-playlist.event';
import { VideoRemovedFromPlaylistEvent } from '../../domain/events/video-removed-from-playlist.event';
import { VideoPlaybackPolicy } from '../../domain/policies/video-playback.policy';
import {
  AddVideoToPlaylistReq,
  CreatePlaylistReq,
  UpdatePlaylistReq,
} from '../../dtos/req.dto';
import { PlaylistRes, WatchVideoRes } from '../../dtos/res.dto';
import { AddVideoToPlaylistUseCase } from '../usecases/add-video-to-playlist.usecase';
import { CreatePlaylistUseCase } from '../usecases/create-playlist.usecase';
import { ManagePlaylistUseCase } from '../usecases/manage-playlist.usecase';
import { WatchPlaylistUseCase } from '../usecases/watch-playlist.usecase';

const RFC_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class PlaylistService
  implements
    CreatePlaylistUseCase,
    AddVideoToPlaylistUseCase,
    ManagePlaylistUseCase,
    WatchPlaylistUseCase
{
  private readonly logger = new Logger(PlaylistService.name);
  private readonly policy: VideoPlaybackPolicy;

  constructor(
    @InjectRepository(Playlist)
    private readonly playlistRepo: Repository<Playlist>,
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    @Inject(EVENT_STREAM_SERVICE)
    private readonly eventStreamService: EventStreamServiceContract,
    @Optional()
    @Inject(STORAGE_CONTRACT)
    private readonly storage?: StorageContract,
    @Optional()
    playbackPolicy?: VideoPlaybackPolicy,
  ) {
    this.policy = playbackPolicy ?? new VideoPlaybackPolicy();
  }

  execute(authorId: string, req: CreatePlaylistReq): Promise<PlaylistRes>;
  execute(authorId: string, req: AddVideoToPlaylistReq): Promise<PlaylistRes>;
  execute(playlistId: string, userId?: string | null): Promise<PlaylistRes>;
  execute(
    playlistId: string,
    userId: string | null | undefined,
    pageReq: PageReq,
  ): Promise<Page<PlaylistRes>>;
  async execute(
    arg1: string,
    arg2?: CreatePlaylistReq | AddVideoToPlaylistReq | string | null | PageReq,
    arg3?: PageReq,
  ): Promise<PlaylistRes | Page<PlaylistRes>> {
    if (arg2 && typeof arg2 === 'object') {
      if ('playlistName' in arg2) {
        return this.createPlaylist(arg1, arg2 as CreatePlaylistReq);
      }
      if ('playlistId' in arg2 && 'videoId' in arg2) {
        return this.addVideoToPlaylist(arg1, arg2 as AddVideoToPlaylistReq);
      }
    }

    const userId = typeof arg2 === 'string' || arg2 === null ? arg2 : undefined;
    const pageReq =
      arg3 ??
      (arg2 instanceof PageReq ||
      (typeof arg2 === 'object' &&
        arg2 !== null &&
        'page' in arg2 &&
        'size' in arg2)
        ? (arg2 as PageReq)
        : undefined);

    return this.watchPlaylist(arg1, userId, pageReq);
  }

  async createPlaylist(
    authorId: string,
    req: CreatePlaylistReq,
  ): Promise<PlaylistRes> {
    const title = req.playlistName.trim();
    if (!title) {
      throw new BadRequestException('Playlist name cannot be empty');
    }

    const existing = await this.playlistRepo.findOne({
      where: { authorId, title },
    });
    if (existing) {
      throw new ConflictException('Playlist with this name already exists');
    }

    const playlist = Playlist.create(
      '',
      authorId,
      title,
      req.playlistDescription,
      req.visibility ?? PlaylistVisibility.PUBLIC,
      [],
    );

    const saved = await this.playlistRepo.save(playlist);
    await this.eventStreamService.publish(
      new PlaylistCreatedEvent(saved.playlistId, authorId, saved.title),
    );

    return this.toPlaylistRes(saved, []);
  }

  async updatePlaylist(
    authorId: string,
    playlistId: string,
    req: UpdatePlaylistReq,
  ): Promise<PlaylistRes> {
    const playlist = await this.playlistRepo.findOne({
      where: { playlistId },
    });
    if (!playlist) {
      throw new NotFoundException('Playlist not found');
    }

    if (playlist.authorId !== authorId) {
      throw new ForbiddenException('You are not the owner of this playlist');
    }

    if (req.playlistName !== undefined) {
      const nextTitle = req.playlistName.trim();
      if (!nextTitle) {
        throw new BadRequestException('Playlist name cannot be empty');
      }
      if (nextTitle !== playlist.title) {
        const duplicate = await this.playlistRepo.findOne({
          where: { authorId, title: nextTitle },
        });
        if (duplicate && duplicate.playlistId !== playlistId) {
          throw new ConflictException('Playlist with this name already exists');
        }
        playlist.title = nextTitle;
      }
    }

    if (req.playlistDescription !== undefined) {
      playlist.description = req.playlistDescription;
    }

    if (req.visibility !== undefined) {
      playlist.visibility = req.visibility;
    }

    if (req.videoIds !== undefined) {
      playlist.reorderVideos(req.videoIds);
    }

    const saved = await this.playlistRepo.save(playlist);
    await this.eventStreamService.publish(
      new PlaylistUpdatedEvent(saved.playlistId, authorId, saved.title),
    );

    const videos = await this.loadPlaylistVideos(saved.videoIds, authorId);
    return this.toPlaylistRes(saved, videos);
  }

  async deletePlaylist(authorId: string, playlistId: string): Promise<void> {
    const playlist = await this.playlistRepo.findOne({
      where: { playlistId },
    });
    if (!playlist) {
      throw new NotFoundException('Playlist not found');
    }

    if (playlist.authorId !== authorId) {
      throw new ForbiddenException('You are not the owner of this playlist');
    }

    await this.playlistRepo.delete({ playlistId });
    await this.eventStreamService.publish(
      new PlaylistDeletedEvent(playlistId, authorId),
    );
  }

  async addVideoToPlaylist(
    authorId: string,
    req: AddVideoToPlaylistReq,
  ): Promise<PlaylistRes> {
    if (!req.playlistId) {
      throw new BadRequestException('Playlist ID is required');
    }

    const playlist = await this.playlistRepo.findOne({
      where: { playlistId: req.playlistId },
    });
    if (!playlist) {
      throw new NotFoundException('Playlist not found');
    }

    if (playlist.authorId !== authorId) {
      throw new ForbiddenException('You are not the owner of this playlist');
    }

    const video = await this.videoRepo.findOne({
      where: { videoId: req.videoId },
    });
    if (!video) {
      throw new NotFoundException('Video not found');
    }

    if (video.authorId !== authorId) {
      const visibility = video.config?.visibility ?? VideoVisibility.PUBLIC;
      if (visibility === VideoVisibility.PRIVATE) {
        throw new ForbiddenException(
          'Cannot add private video of another author to playlist',
        );
      }
      if (visibility === VideoVisibility.SCHEDULED) {
        const scheduledAt = video.config?.scheduledAt
          ? new Date(video.config.scheduledAt)
          : null;
        if (!scheduledAt || Date.now() < scheduledAt.getTime()) {
          throw new ForbiddenException(
            'Cannot add unpublished scheduled video of another author to playlist',
          );
        }
      }
    }

    playlist.addVideo(req.videoId);
    const saved = await this.playlistRepo.save(playlist);

    await this.eventStreamService.publish(
      new VideoAddedToPlaylistEvent(saved.playlistId, req.videoId, authorId),
    );

    const videos = await this.loadPlaylistVideos(saved.videoIds, authorId);
    return this.toPlaylistRes(saved, videos);
  }

  async removeVideoFromPlaylist(
    authorId: string,
    playlistId: string,
    videoId: string,
  ): Promise<PlaylistRes> {
    const playlist = await this.playlistRepo.findOne({
      where: { playlistId },
    });
    if (!playlist) {
      throw new NotFoundException('Playlist not found');
    }

    if (playlist.authorId !== authorId) {
      throw new ForbiddenException('You are not the owner of this playlist');
    }

    playlist.removeVideo(videoId);
    const saved = await this.playlistRepo.save(playlist);

    await this.eventStreamService.publish(
      new VideoRemovedFromPlaylistEvent(saved.playlistId, videoId, authorId),
    );

    const videos = await this.loadPlaylistVideos(saved.videoIds, authorId);
    return this.toPlaylistRes(saved, videos);
  }

  async watchPlaylist(
    playlistId: string,
    userId?: string | null,
    pageReq?: PageReq,
  ): Promise<PlaylistRes | Page<PlaylistRes>> {
    const playlist = await this.playlistRepo.findOne({
      where: { playlistId },
    });
    if (!playlist) {
      throw new NotFoundException('Playlist not found');
    }

    if (
      playlist.visibility === PlaylistVisibility.PRIVATE &&
      playlist.authorId !== userId
    ) {
      throw new ForbiddenException('This playlist is private');
    }

    const videos = await this.loadPlaylistVideos(playlist.videoIds, userId);
    const playlistRes = this.toPlaylistRes(playlist, videos);

    if (pageReq) {
      return Page.of([playlistRes], 1, pageReq);
    }

    return playlistRes;
  }

  getPlayListByAuthorId(
    authorId: string,
    userId?: string | null,
  ): Promise<PlaylistRes[]>;
  getPlayListByAuthorId(
    authorId: string,
    userId: string | null | undefined,
    pageReq: PageReq,
  ): Promise<Page<PlaylistRes>>;
  async getPlayListByAuthorId(
    authorId: string,
    userId?: string | null,
    pageReq?: PageReq,
  ): Promise<PlaylistRes[] | Page<PlaylistRes>> {
    let targetAuthorId = authorId;
    if (authorId === 'me') {
      if (!userId) {
        throw new UnauthorizedException(
          'Authentication required to view your playlists',
        );
      }
      targetAuthorId = userId;
    } else if (!RFC_UUID_REGEX.test(authorId)) {
      throw new BadRequestException(
        'Invalid authorId: expected a valid UUID',
      );
    }

    const isOwner = userId === targetAuthorId;
    const where: Record<string, unknown> = { authorId: targetAuthorId };
    if (!isOwner) {
      where.visibility = PlaylistVisibility.PUBLIC;
    }

    if (pageReq) {
      const skip = (pageReq.page - 1) * pageReq.size;
      const [playlists, total] = await this.playlistRepo.findAndCount({
        where,
        order: { createdAt: 'DESC' },
        skip,
        take: pageReq.size,
      });

      const resList = await Promise.all(
        playlists.map(async (pl) => {
          const videos = await this.loadPlaylistVideos(pl.videoIds, userId);
          return this.toPlaylistRes(pl, videos);
        }),
      );

      return Page.of(resList, total, pageReq);
    }

    const playlists = await this.playlistRepo.find({
      where,
      order: { createdAt: 'DESC' },
    });

    return Promise.all(
      playlists.map(async (pl) => {
        const videos = await this.loadPlaylistVideos(pl.videoIds, userId);
        return this.toPlaylistRes(pl, videos);
      }),
    );
  }

  private toPlaylistRes(
    playlist: Playlist,
    videos?: WatchVideoRes[],
  ): PlaylistRes {
    return PlaylistRes.of(
      playlist.playlistId,
      playlist.title,
      playlist.description ?? '',
      videos,
      {
        authorId: playlist.authorId,
        visibility: playlist.visibility,
        videoCount: videos ? videos.length : (playlist.videoIds?.length ?? 0),
        createdAt: playlist.createdAt,
        updatedAt: playlist.updatedAt,
      },
    );
  }

  private async loadPlaylistVideos(
    videoIds: string[] | undefined,
    userId?: string | null,
  ): Promise<WatchVideoRes[]> {
    if (!videoIds || videoIds.length === 0) {
      return [];
    }

    const foundVideos = await this.videoRepo.find({
      where: { videoId: In(videoIds) },
    });

    const videoMap = new Map<string, Video>();
    for (const v of foundVideos) {
      videoMap.set(v.videoId, v);
    }

    const now = new Date();
    const visibleVideos: Video[] = [];
    for (const id of videoIds) {
      const v = videoMap.get(id);
      if (!this.policy.canIncludeInPlaylistView(v, userId, now)) {
        continue;
      }
      visibleVideos.push(v!);
    }

    return Promise.all(
      visibleVideos.map(async (v) => {
        const thumbnail = await this.presignPublicThumbnail(
          v.thumbnail || v.processingMetadata?.thumbnailKey,
        );
        return WatchVideoRes.of(
          v.videoId,
          v.authorId,
          v.description,
          v.title,
          thumbnail,
          v.videoFile,
          v.views,
          v.likesCount,
          v.sharesCount,
          {
            duration: v.processingMetadata?.duration ?? null,
            visibility: v.config?.visibility,
            createdAt: v.createdAt,
          },
        );
      }),
    );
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
      const presigned = await this.storage.getPublicPresignedDownloadUrl(
        keyOrUrl,
      );
      return presigned.url;
    } catch (error) {
      this.logger.warn(
        `Failed to presign playlist video thumbnail key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return keyOrUrl;
    }
  }
}

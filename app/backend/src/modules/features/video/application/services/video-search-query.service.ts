import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';
import { Page } from '../../../../../common/dtos/page.dto';
import {
  STORAGE_CONTRACT,
  StorageContract,
} from '../../../../core/storage';
import {
  SearchPlaylistCandidate,
  SearchVideoCandidate,
  VideoSearchContract,
  VideoSearchParams,
} from '../../contracts/video-search.contract';
import { Playlist } from '../../domain/entities/playlist.entity';
import { Video } from '../../domain/entities/video.entity';
import { PlaylistVisibility } from '../../domain/enums/playlist-visibility.enum';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';

@Injectable()
export class VideoSearchQueryService implements VideoSearchContract {
  private readonly logger = new Logger(VideoSearchQueryService.name);

  constructor(
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    @InjectRepository(Playlist)
    private readonly playlistRepo: Repository<Playlist>,
    @Optional()
    @Inject(STORAGE_CONTRACT)
    private readonly storage?: StorageContract,
  ) {}

  async searchPublicVideos(
    params: VideoSearchParams,
  ): Promise<SearchVideoCandidate[]> {
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    const phrase = params.query?.trim() ?? '';
    if (limit === 0 || !phrase) {
      return [];
    }

    const tokens = this.normalizeTokens(params.tokens);
    const phrasePattern = `%${this.escapeLikePattern(phrase)}%`;

    const qb = this.videoRepo.createQueryBuilder('v');
    this.applyPublicProcessedFilter(qb, new Date());

    qb.andWhere(
      new Brackets((whereQb) => {
        whereQb
          .where("v.title ILIKE :phrasePattern ESCAPE '\\'", {
            phrasePattern,
          })
          .orWhere("v.description ILIKE :phrasePattern ESCAPE '\\'", {
            phrasePattern,
          });

        if (tokens.length > 0) {
          whereQb.orWhere(
            new Brackets((tokenQb) => {
              tokens.forEach((token, index) => {
                const paramKey = `tokenPattern${index}`;
                const tokenPattern = `%${this.escapeLikePattern(token)}%`;
                if (index === 0) {
                  tokenQb.where(`v.title ILIKE :${paramKey} ESCAPE '\\'`, {
                    [paramKey]: tokenPattern,
                  });
                } else {
                  tokenQb.andWhere(`v.title ILIKE :${paramKey} ESCAPE '\\'`, {
                    [paramKey]: tokenPattern,
                  });
                }
              });
            }),
          );
        }
      }),
    );

    qb.orderBy('v.views', 'DESC')
      .addOrderBy('v.createdAt', 'DESC')
      .limit(limit);

    const videos = await qb.getMany();
    return this.mapVideosWithPresignedThumbnails(videos);
  }

  async searchPublicPlaylists(
    params: VideoSearchParams,
  ): Promise<SearchPlaylistCandidate[]> {
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    const phrase = params.query?.trim() ?? '';
    if (limit === 0 || !phrase) {
      return [];
    }

    const tokens = this.normalizeTokens(params.tokens);
    const phrasePattern = `%${this.escapeLikePattern(phrase)}%`;

    const qb = this.playlistRepo.createQueryBuilder('p');
    qb.where('p.visibility = :publicVisibility', {
      publicVisibility: PlaylistVisibility.PUBLIC,
    });

    qb.andWhere(
      new Brackets((whereQb) => {
        whereQb
          .where("p.title ILIKE :phrasePattern ESCAPE '\\'", {
            phrasePattern,
          })
          .orWhere("p.description ILIKE :phrasePattern ESCAPE '\\'", {
            phrasePattern,
          });

        if (tokens.length > 0) {
          whereQb.orWhere(
            new Brackets((tokenQb) => {
              tokens.forEach((token, index) => {
                const paramKey = `playlistTokenPattern${index}`;
                const tokenPattern = `%${this.escapeLikePattern(token)}%`;
                if (index === 0) {
                  tokenQb.where(`p.title ILIKE :${paramKey} ESCAPE '\\'`, {
                    [paramKey]: tokenPattern,
                  });
                } else {
                  tokenQb.andWhere(`p.title ILIKE :${paramKey} ESCAPE '\\'`, {
                    [paramKey]: tokenPattern,
                  });
                }
              });
            }),
          );
        }
      }),
    );

    qb.orderBy('p.updatedAt', 'DESC').limit(limit);

    const playlists = await qb.getMany();
    if (playlists.length === 0) {
      return [];
    }

    const allVideoIds = Array.from(
      new Set(playlists.flatMap((p) => p.videoIds ?? []).filter(Boolean)),
    );

    const publicVideoMap = new Map<string, Video>();
    if (allVideoIds.length > 0) {
      const videoQb = this.videoRepo.createQueryBuilder('v');
      this.applyPublicProcessedFilter(videoQb, new Date());
      videoQb.andWhere('v.videoId IN (:...videoIds)', {
        videoIds: allVideoIds,
      });
      const publicVideos = await videoQb.getMany();
      for (const video of publicVideos) {
        publicVideoMap.set(video.videoId, video);
      }
    }

    const rawThumbnailKeys = playlists.map((playlist) => {
      const firstPublicVideo = (playlist.videoIds ?? [])
        .map((id) => publicVideoMap.get(id))
        .find((video): video is Video => Boolean(video));
      return (
        firstPublicVideo?.thumbnail ||
        firstPublicVideo?.processingMetadata?.thumbnailKey ||
        ''
      );
    });

    const presignedMap = await this.batchPresignThumbnails(rawThumbnailKeys);

    return playlists.map((playlist, index) => {
      const rawKey = rawThumbnailKeys[index] ?? '';
      return {
        playlistId: playlist.playlistId,
        authorId: playlist.authorId,
        title: playlist.title,
        description: playlist.description ?? '',
        videoCount: (playlist.videoIds ?? []).length,
        thumbnailUrl: rawKey ? (presignedMap.get(rawKey) ?? '') : '',
        createdAt: playlist.createdAt,
        updatedAt: playlist.updatedAt,
      };
    });
  }

  async getAuthorPublicVideos(
    authorId: string,
    page = 1,
    size = 20,
  ): Promise<Page<SearchVideoCandidate>> {
    const safePage = Math.max(1, Math.floor(page || 1));
    const safeSize = Math.min(50, Math.max(1, Math.floor(size || 20)));
    const trimmedAuthorId = authorId?.trim() ?? '';

    if (!trimmedAuthorId) {
      return Page.of([], 0, { page: safePage, size: safeSize });
    }

    const qb = this.videoRepo.createQueryBuilder('v');
    this.applyPublicProcessedFilter(qb, new Date());
    qb.andWhere('v.authorId = :authorId', { authorId: trimmedAuthorId })
      .orderBy('v.createdAt', 'DESC')
      .skip((safePage - 1) * safeSize)
      .take(safeSize);

    const [videos, total] = await qb.getManyAndCount();
    const items = await this.mapVideosWithPresignedThumbnails(videos);
    return Page.of(items, total, { page: safePage, size: safeSize });
  }

  private applyPublicProcessedFilter(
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

  private normalizeTokens(tokens?: string[]): string[] {
    return Array.from(
      new Set((tokens ?? []).map((t) => t.trim()).filter(Boolean)),
    ).slice(0, 8);
  }

  private escapeLikePattern(value: string): string {
    return value.replace(/[\\%_]/g, (match) => `\\${match}`);
  }

  private async mapVideosWithPresignedThumbnails(
    videos: Video[],
  ): Promise<SearchVideoCandidate[]> {
    if (videos.length === 0) {
      return [];
    }

    const rawKeys = videos.map(
      (video) =>
        video.thumbnail || video.processingMetadata?.thumbnailKey || '',
    );
    const presignedMap = await this.batchPresignThumbnails(rawKeys);

    return videos.map((video, index) => {
      const rawKey = rawKeys[index] ?? '';
      return {
        videoId: video.videoId,
        authorId: video.authorId,
        title: video.title,
        description: video.description ?? '',
        thumbnailUrl: rawKey ? (presignedMap.get(rawKey) ?? '') : '',
        views: Number(video.views ?? 0),
        likesCount: Number(video.likesCount ?? 0),
        sharesCount: Number(video.sharesCount ?? 0),
        durationSeconds: video.processingMetadata?.duration ?? null,
        createdAt: video.createdAt,
      };
    });
  }

  private async batchPresignThumbnails(
    keysOrUrls: string[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const uniqueKeys = Array.from(new Set(keysOrUrls.filter(Boolean)));
    if (uniqueKeys.length === 0) {
      return result;
    }

    await Promise.all(
      uniqueKeys.map(async (keyOrUrl) => {
        if (/^https?:\/\//i.test(keyOrUrl) || !this.storage) {
          result.set(keyOrUrl, keyOrUrl);
          return;
        }
        try {
          const presigned =
            await this.storage.getPublicPresignedDownloadUrl(keyOrUrl);
          result.set(keyOrUrl, presigned.url);
        } catch (error) {
          this.logger.warn(
            `Failed to presign thumbnail key=${keyOrUrl}: ${error instanceof Error ? error.message : String(error)}`,
          );
          result.set(keyOrUrl, '');
        }
      }),
    );

    return result;
  }
}

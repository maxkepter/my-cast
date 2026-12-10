import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository, SelectQueryBuilder } from 'typeorm';
import { Page } from '../../../../../common/dtos/page.dto';
import {
  escapeLikePattern,
  normalizeTokens,
} from '../../../../../common/utils/search.util';
import {
  SearchPlaylistCandidateRes,
  SearchVideoCandidateRes,
  VideoSearchContract,
  VideoSearchReq,
} from '../../contracts/video-search.contract';
import { Playlist } from '../../domain/entities/playlist.entity';
import { Video } from '../../domain/entities/video.entity';
import { PlaylistVisibility } from '../../domain/enums/playlist-visibility.enum';
import { VideoStatus } from '../../domain/enums/video-status.enum';
import { VideoVisibility } from '../../domain/enums/video-visibility.enum';
import { VideoAssetUrlService } from './video-asset-url.service';

@Injectable()
export class VideoSearchQueryService implements VideoSearchContract {
  private readonly assetUrlService: VideoAssetUrlService;

  constructor(
    @InjectRepository(Video)
    private readonly videoRepo: Repository<Video>,
    @InjectRepository(Playlist)
    private readonly playlistRepo: Repository<Playlist>,
    @Optional()
    videoAssetUrlService?: VideoAssetUrlService,
  ) {
    this.assetUrlService = videoAssetUrlService ?? new VideoAssetUrlService();
  }

  async searchPublicVideos(
    params: VideoSearchReq,
  ): Promise<SearchVideoCandidateRes[]> {
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    const phrase = params.query?.trim() ?? '';
    if (limit === 0 || !phrase) {
      return [];
    }

    const tokens = normalizeTokens(params.tokens);
    const phrasePattern = `%${escapeLikePattern(phrase)}%`;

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
                const tokenPattern = `%${escapeLikePattern(token)}%`;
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
    return this.assetUrlService.mapVideosWithPresignedThumbnails(videos);
  }

  async searchPublicPlaylists(
    params: VideoSearchReq,
  ): Promise<SearchPlaylistCandidateRes[]> {
    const limit = Math.max(0, Math.floor(params.limit ?? 0));
    const phrase = params.query?.trim() ?? '';
    if (limit === 0 || !phrase) {
      return [];
    }

    const tokens = normalizeTokens(params.tokens);
    const phrasePattern = `%${escapeLikePattern(phrase)}%`;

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
                const tokenPattern = `%${escapeLikePattern(token)}%`;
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

    const presignedMap =
      await this.assetUrlService.batchPresignThumbnails(rawThumbnailKeys);

    return playlists.map((playlist, index) => {
      const rawKey = rawThumbnailKeys[index] ?? '';
      const thumbnailUrl = rawKey ? (presignedMap.get(rawKey) ?? '') : '';
      return SearchPlaylistCandidateRes.of(playlist, thumbnailUrl);
    });
  }

  async getAuthorPublicVideos(
    authorId: string,
    page = 1,
    size = 20,
  ): Promise<Page<SearchVideoCandidateRes>> {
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
    const items =
      await this.assetUrlService.mapVideosWithPresignedThumbnails(videos);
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
}

import type { Video } from '../domain/entities/video.entity';

export const VIDEO_QUERY_CONTRACT = Symbol('VIDEO_QUERY_CONTRACT');

export class VideoBasicInfoRes {
  videoId!: string;
  authorId!: string;
  isCommentsAllowed!: boolean;
  isActive!: boolean;

  static of(video: Video): VideoBasicInfoRes {
    const res = new VideoBasicInfoRes();
    res.videoId = video.videoId;
    res.authorId = video.authorId;
    res.isCommentsAllowed = video.config?.allowComments ?? true;
    res.isActive = true;
    return res;
  }
}

export class RecommendedVideoCandidateRes {
  videoId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  thumbnailUrl!: string;
  views!: number;
  views7d!: number;
  likesCount!: number;
  sharesCount!: number;
  durationSeconds!: number | null;
  createdAt!: Date;
  watchedAt?: Date | null;

  static of(
    video: Video,
    views7d: number,
    thumbnailUrl: string,
    watchedAt?: Date | null,
  ): RecommendedVideoCandidateRes {
    const res = new RecommendedVideoCandidateRes();
    res.videoId = video.videoId;
    res.authorId = video.authorId;
    res.title = video.title;
    res.description = video.description ?? '';
    res.thumbnailUrl = thumbnailUrl;
    res.views = Number(video.views ?? 0);
    res.views7d = Number(views7d ?? 0);
    res.likesCount = Number(video.likesCount ?? 0);
    res.sharesCount = Number(video.sharesCount ?? 0);
    res.durationSeconds = video.processingMetadata?.duration ?? null;
    res.createdAt = video.createdAt;
    if (watchedAt !== undefined) {
      res.watchedAt = watchedAt;
    }
    return res;
  }
}

export class TrendingVideosReq {
  limit!: number;
  authorId?: string;
  excludeVideoIds?: string[];
}

export class LatestVideosByAuthorsReq {
  authorIds!: string[];
  limit!: number;
  excludeVideoIds?: string[];
}

export class WatchHistoryVideosReq {
  userId!: string;
  limit!: number;
}

export interface VideoQueryContract {
  // Existing methods (keep intact)
  getVideoBasicInfo(videoId: string): Promise<VideoBasicInfoRes | null>;
  isAuthorOfVideo(videoId: string, userId: string): Promise<boolean>;

  // New read-only recommendation query methods
  getTrendingVideosLast7Days(
    params: TrendingVideosReq,
  ): Promise<RecommendedVideoCandidateRes[]>;

  getLatestVideosByAuthors(
    params: LatestVideosByAuthorsReq,
  ): Promise<RecommendedVideoCandidateRes[]>;

  getRecentWatchHistoryVideos(
    params: WatchHistoryVideosReq,
  ): Promise<RecommendedVideoCandidateRes[]>;
}

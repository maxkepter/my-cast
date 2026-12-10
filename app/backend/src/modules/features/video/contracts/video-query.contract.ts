export const VIDEO_QUERY_CONTRACT = Symbol('VIDEO_QUERY_CONTRACT');

export interface VideoBasicInfo {
  videoId: string;
  authorId: string;
  isCommentsAllowed: boolean;
  isActive: boolean;
}

export interface RecommendedVideoCandidate {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  views: number;
  views7d: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: Date;
  watchedAt?: Date | null;
}

export interface VideoQueryContract {
  // Existing methods (keep intact)
  getVideoBasicInfo(videoId: string): Promise<VideoBasicInfo | null>;
  isAuthorOfVideo(videoId: string, userId: string): Promise<boolean>;

  // New read-only recommendation query methods
  getTrendingVideosLast7Days(params: {
    limit: number;
    authorId?: string;
    excludeVideoIds?: string[];
  }): Promise<RecommendedVideoCandidate[]>;

  getLatestVideosByAuthors(params: {
    authorIds: string[];
    limit: number;
    excludeVideoIds?: string[];
  }): Promise<RecommendedVideoCandidate[]>;

  getRecentWatchHistoryVideos(params: {
    userId: string;
    limit: number;
  }): Promise<RecommendedVideoCandidate[]>;
}

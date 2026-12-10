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

const buildMockTrendingCandidates = (): RecommendedVideoCandidate[] => {
  const baseTime = Date.UTC(2026, 11, 1, 12, 0, 0);
  return Array.from({ length: 40 }, (_, index) => {
    const rank = index + 1;
    const authorId = index < 25 ? 'creator-uuid-1' : 'creator-uuid-2';
    return {
      videoId: `trending-video-${rank}`,
      authorId,
      title: `Trending Video #${rank}`,
      description: `Trending description #${rank}`,
      thumbnailUrl: `https://cdn.mycast.local/thumbnails/trending-${rank}.jpg`,
      views: 10000 - rank * 100,
      views7d: 5000 - rank * 50,
      likesCount: 500 - rank * 5,
      sharesCount: 100 - rank,
      durationSeconds: 180 + rank * 10,
      createdAt: new Date(baseTime - rank * 3600 * 1000),
    };
  });
};

export const MockVideoQueryContract: VideoQueryContract = {
  getVideoBasicInfo: async (
    videoId: string,
  ): Promise<VideoBasicInfo | null> => ({
    videoId,
    authorId: 'creator-uuid-1',
    isCommentsAllowed: true,
    isActive: true,
  }),
  isAuthorOfVideo: async (videoId: string, userId: string): Promise<boolean> =>
    userId === 'creator-uuid-1',
  getTrendingVideosLast7Days: async ({
    limit,
    authorId,
    excludeVideoIds,
  }): Promise<RecommendedVideoCandidate[]> => {
    const excludeSet = new Set(excludeVideoIds ?? []);
    return buildMockTrendingCandidates()
      .filter((item) => (!authorId ? true : item.authorId === authorId))
      .filter((item) => !excludeSet.has(item.videoId))
      .slice(0, Math.max(0, limit));
  },
  getLatestVideosByAuthors: async ({
    authorIds,
    limit,
    excludeVideoIds,
  }): Promise<RecommendedVideoCandidate[]> => {
    if (!authorIds || authorIds.length === 0 || limit <= 0) {
      return [];
    }
    const excludeSet = new Set(excludeVideoIds ?? []);
    const baseTime = Date.UTC(2026, 11, 8, 12, 0, 0);
    const items: RecommendedVideoCandidate[] = [];
    const perAuthor = 15;
    for (let i = 0; i < perAuthor; i += 1) {
      for (const authorId of authorIds) {
        const videoId = `sub-${authorId}-video-${i + 1}`;
        if (excludeSet.has(videoId)) {
          continue;
        }
        items.push({
          videoId,
          authorId,
          title: `Subscribed Video ${i + 1} by ${authorId}`,
          description: `Subscribed description ${i + 1}`,
          thumbnailUrl: `https://cdn.mycast.local/thumbnails/${videoId}.jpg`,
          views: 500 - i * 10,
          views7d: 0,
          likesCount: 50 - i,
          sharesCount: 10,
          durationSeconds: 240,
          createdAt: new Date(baseTime - items.length * 1800 * 1000),
        });
      }
    }
    return items
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  },
  getRecentWatchHistoryVideos: async ({
    userId,
    limit,
  }): Promise<RecommendedVideoCandidate[]> => {
    if (!userId || userId === 'empty-history-user' || limit <= 0) {
      return [];
    }
    const baseTime = Date.UTC(2026, 11, 8, 18, 0, 0);
    return Array.from({ length: Math.min(limit, 10) }, (_, index) => {
      const idx = index + 1;
      const watchedAt = new Date(baseTime - index * 600 * 1000);
      return {
        videoId: `history-video-${idx}`,
        authorId: idx % 2 === 1 ? 'creator-uuid-1' : 'creator-uuid-2',
        title: `Recently Watched #${idx}`,
        description: `History description #${idx}`,
        thumbnailUrl: `https://cdn.mycast.local/thumbnails/history-${idx}.jpg`,
        views: 1200 - idx * 20,
        views7d: 0,
        likesCount: 80,
        sharesCount: 12,
        durationSeconds: 300,
        createdAt: new Date(baseTime - idx * 86400 * 1000),
        watchedAt,
      };
    });
  },
};

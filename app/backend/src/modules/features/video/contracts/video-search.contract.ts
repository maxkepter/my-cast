export const VIDEO_SEARCH_CONTRACT = Symbol('VIDEO_SEARCH_CONTRACT');

export interface SearchVideoCandidate {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: Date;
}

export interface SearchPlaylistCandidate {
  playlistId: string;
  authorId: string;
  title: string;
  description: string;
  videoCount: number;
  thumbnailUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoSearchParams {
  query: string;
  tokens: string[];
  limit: number;
}

export interface VideoSearchContract {
  searchPublicVideos(params: VideoSearchParams): Promise<SearchVideoCandidate[]>;
  searchPublicPlaylists(
    params: VideoSearchParams,
  ): Promise<SearchPlaylistCandidate[]>;
}

const matchesSearchQuery = (
  primaryText: string,
  secondaryText: string,
  query: string,
  tokens: string[],
): boolean => {
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery || normalizedQuery.includes('empty-search')) {
    return false;
  }

  const primary = primaryText.toLowerCase();
  const secondary = secondaryText.toLowerCase();

  if (primary.includes(normalizedQuery) || secondary.includes(normalizedQuery)) {
    return true;
  }

  const normalizedTokens = tokens
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (normalizedTokens.length === 0) {
    return false;
  }

  return (
    normalizedTokens.every((token) => primary.includes(token)) ||
    normalizedTokens.every((token) => secondary.includes(token))
  );
};

const buildMockVideoCandidates = (): SearchVideoCandidate[] => {
  const baseTime = Date.UTC(2026, 11, 1, 12, 0, 0);
  const titles = [
    'MyCast Studio Tour 2026',
    'Podcast Session #12 - Clean Architecture',
    'NestJS 11 Microservices & RabbitMQ Deep Dive',
    'Next.js App Router Streaming Guide',
    'Lofi Chill Beats for Coding',
    'FFmpeg HLS Transcoding Pipeline Explained',
    'MyCast Creator Workflow & Audio Setup',
    'TypeORM Performance Tuning Tips',
    'Building Real-Time Dashboards with SSE',
    'MyCast Community Spotlight #4',
  ];

  return titles.map((title, index) => {
    const rank = index + 1;
    return {
      videoId: `search-video-${rank}`,
      authorId: rank % 2 === 1 ? 'creator-uuid-1' : 'creator-uuid-2',
      title,
      description: `Detailed walkthrough and insights for ${title}`,
      thumbnailUrl: `https://cdn.mycast.local/thumbnails/search-video-${rank}.jpg`,
      views: 50000 - rank * 3500,
      likesCount: 2500 - rank * 150,
      sharesCount: 400 - rank * 25,
      durationSeconds: 300 + rank * 45,
      createdAt: new Date(baseTime - rank * 86400 * 1000),
    };
  });
};

const buildMockPlaylistCandidates = (): SearchPlaylistCandidate[] => {
  const baseTime = Date.UTC(2026, 11, 2, 12, 0, 0);
  const titles = [
    'MyCast Originals 2026',
    'Backend Architecture & NestJS Mastery',
    'Frontend Next.js & Tailwind Series',
    'Late Night Lofi & Focus Mixes',
    'Podcast Engineering Essentials',
    'FFmpeg & Video Streaming Bootcamp',
  ];
  const counts = [12, 8, 15, 6, 4, 2];

  return titles.map((title, index) => {
    const rank = index + 1;
    const createdAt = new Date(baseTime - rank * 172800 * 1000);
    return {
      playlistId: `search-playlist-${rank}`,
      authorId: rank % 2 === 1 ? 'creator-uuid-1' : 'creator-uuid-2',
      title,
      description: `Curated public playlist covering ${title}`,
      videoCount: counts[index] ?? 5,
      thumbnailUrl: `https://cdn.mycast.local/thumbnails/search-playlist-${rank}.jpg`,
      createdAt,
      updatedAt: new Date(createdAt.getTime() + 3600 * 1000),
    };
  });
};

export const MockVideoSearchContract: VideoSearchContract = {
  searchPublicVideos: async ({
    query,
    tokens,
    limit,
  }: VideoSearchParams): Promise<SearchVideoCandidate[]> => {
    const safeLimit = Math.max(0, Math.floor(limit ?? 0));
    if (safeLimit === 0) {
      return [];
    }

    return buildMockVideoCandidates()
      .filter((item) =>
        matchesSearchQuery(item.title, item.description, query, tokens),
      )
      .slice(0, safeLimit);
  },

  searchPublicPlaylists: async ({
    query,
    tokens,
    limit,
  }: VideoSearchParams): Promise<SearchPlaylistCandidate[]> => {
    const safeLimit = Math.max(0, Math.floor(limit ?? 0));
    if (safeLimit === 0) {
      return [];
    }

    return buildMockPlaylistCandidates()
      .filter((item) =>
        matchesSearchQuery(item.title, item.description, query, tokens),
      )
      .slice(0, safeLimit);
  },
};

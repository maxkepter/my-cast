export const CHANNEL_SEARCH_CONTRACT = Symbol('CHANNEL_SEARCH_CONTRACT');

export interface SearchChannelCandidate {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  followersCount: number;
  totalVideos: number;
  totalViews: number;
  createdAt: Date;
  isFollowedByViewer?: boolean;
}

export interface ChannelSearchParams {
  query: string;
  tokens: string[];
  limit: number;
  viewerId?: string | null;
}

export interface ChannelSearchContract {
  searchActiveChannels(
    params: ChannelSearchParams,
  ): Promise<SearchChannelCandidate[]>;
}

const MOCK_ACTIVE_CHANNELS: Omit<SearchChannelCandidate, 'isFollowedByViewer'>[] =
  [
    {
      channelId: 'channel-uuid-1',
      ownerId: 'creator-uuid-1',
      name: 'MyCast Tech Studio',
      handle: '@mycasttech',
      bio: 'NestJS, TypeScript, and video streaming engineering.',
      avatarUrl: 'https://cdn.example/avatars/mycasttech.png',
      followersCount: 12500,
      totalVideos: 48,
      totalViews: 450000,
      createdAt: new Date('2025-01-10T00:00:00.000Z'),
    },
    {
      channelId: 'channel-uuid-2',
      ownerId: 'creator-uuid-2',
      name: 'Podcast Daily VN',
      handle: '@podcastdaily',
      bio: 'Daily tech and creator economy podcasts.',
      avatarUrl: 'https://cdn.example/avatars/podcastdaily.png',
      followersCount: 8400,
      totalVideos: 120,
      totalViews: 310000,
      createdAt: new Date('2025-02-15T00:00:00.000Z'),
    },
    {
      channelId: 'channel-uuid-3',
      ownerId: 'creator-uuid-3',
      name: 'FFmpeg & Transcoding Lab',
      handle: '@ffmpeglab',
      bio: 'Deep dives into HLS, adaptive bitrate, and media pipelines.',
      avatarUrl: 'https://cdn.example/avatars/ffmpeglab.png',
      followersCount: 5300,
      totalVideos: 32,
      totalViews: 195000,
      createdAt: new Date('2025-03-20T00:00:00.000Z'),
    },
    {
      channelId: 'channel-uuid-4',
      ownerId: 'creator-uuid-4',
      name: 'Design Systems & UI',
      handle: '@designui',
      bio: 'Tailwind CSS, Next.js App Router, and accessible interfaces.',
      avatarUrl: 'https://cdn.example/avatars/designui.png',
      followersCount: 4100,
      totalVideos: 27,
      totalViews: 98000,
      createdAt: new Date('2025-04-05T00:00:00.000Z'),
    },
    {
      channelId: 'channel-uuid-5',
      ownerId: 'creator-uuid-5',
      name: 'Indie Creator Acoustic',
      handle: '@indieacoustic',
      bio: 'Live audio sessions and studio gear reviews.',
      avatarUrl: 'https://cdn.example/avatars/indieacoustic.png',
      followersCount: 2900,
      totalVideos: 19,
      totalViews: 64000,
      createdAt: new Date('2025-05-12T00:00:00.000Z'),
    },
  ];

export const MockChannelSearchContract: ChannelSearchContract = {
  searchActiveChannels: async ({
    query,
    tokens,
    limit,
    viewerId,
  }: ChannelSearchParams): Promise<SearchChannelCandidate[]> => {
    if (limit <= 0) {
      return [];
    }

    const normalizedQuery = query.trim().toLowerCase();
    const cleanQuery = normalizedQuery.replace(/^@+/, '');
    const normalizedTokens = tokens
      .map((t) => t.trim().toLowerCase().replace(/^@+/, ''))
      .filter(Boolean);

    if (!normalizedQuery && normalizedTokens.length === 0) {
      return [];
    }

    const matched = MOCK_ACTIVE_CHANNELS.filter((channel) => {
      const name = channel.name.toLowerCase();
      const handle = channel.handle.toLowerCase();
      const handleBare = handle.replace(/^@+/, '');
      const bio = channel.bio.toLowerCase();

      const queryMatches =
        normalizedQuery.length > 0 &&
        (name.includes(normalizedQuery) ||
          handle.includes(normalizedQuery) ||
          (cleanQuery.length > 0 && handleBare.includes(cleanQuery)) ||
          bio.includes(normalizedQuery));

      const tokensMatch =
        normalizedTokens.length > 0 &&
        normalizedTokens.every(
          (token) =>
            name.includes(token) ||
            handleBare.includes(token) ||
            bio.includes(token),
        );

      return queryMatches || tokensMatch;
    }).slice(0, limit);

    const hasAuthenticatedViewer = Boolean(viewerId && viewerId !== 'guest');

    return matched.map((channel) => ({
      ...channel,
      isFollowedByViewer: hasAuthenticatedViewer
        ? channel.channelId === 'channel-uuid-1'
        : false,
    }));
  },
};

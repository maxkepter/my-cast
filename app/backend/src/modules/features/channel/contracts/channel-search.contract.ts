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

export const CHANNEL_QUERY_CONTRACT = Symbol('CHANNEL_QUERY_CONTRACT');

export interface ChannelBasicInfo {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  isActive: boolean;
}

export interface ChannelSummary {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  isActive: boolean;
}

export interface ChannelWatchSummary extends ChannelSummary {
  followersCount: number;
  isFollowedByViewer: boolean;
}

export interface ChannelQueryContract {
  getChannelBasicInfo(channelId: string): Promise<ChannelBasicInfo | null>;
  isOwnerOfChannel(channelId: string, userId: string): Promise<boolean>;
  getSubscribedOwnerIds(followerId: string): Promise<string[]>;
  getChannelsByOwnerIds(ownerIds: string[]): Promise<ChannelSummary[]>;
  getChannelByOwnerId(ownerId: string): Promise<ChannelSummary | null>;
  getChannelDetailByOwnerId(
    ownerId: string,
    viewerId?: string | null,
  ): Promise<ChannelWatchSummary | null>;
}

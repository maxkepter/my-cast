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

export const MockChannelQueryContract: ChannelQueryContract = {
  getChannelBasicInfo: async (channelId: string) => ({
    channelId,
    ownerId: 'creator-uuid-1',
    name: 'Sample Channel',
    handle: '@samplechannel',
    isActive: true,
  }),
  isOwnerOfChannel: async (channelId: string, userId: string) =>
    userId === 'creator-uuid-1',
  getSubscribedOwnerIds: async (followerId: string) =>
    followerId === 'no-sub-user' ? [] : ['creator-uuid-1', 'creator-uuid-2'],
  getChannelsByOwnerIds: async (ownerIds: string[]) => {
    const uniqueOwnerIds = Array.from(new Set(ownerIds.filter(Boolean)));
    return uniqueOwnerIds.map((ownerId, index) => ({
      channelId: `channel-uuid-${index + 1}`,
      ownerId,
      name: `Sample Channel ${index + 1}`,
      handle: `@samplechannel${index + 1}`,
      avatarUrl: '',
      isActive: true,
    }));
  },
  getChannelByOwnerId: async (ownerId: string) => ({
    channelId: 'channel-uuid-1',
    ownerId,
    name: 'Sample Channel',
    handle: '@samplechannel',
    avatarUrl: '',
    isActive: true,
  }),
  getChannelDetailByOwnerId: async (
    ownerId: string,
    viewerId?: string | null,
  ) => ({
    channelId: 'channel-uuid-1',
    ownerId,
    name: 'Sample Channel',
    handle: '@samplechannel',
    avatarUrl: '',
    isActive: true,
    followersCount: 42,
    isFollowedByViewer: Boolean(viewerId),
  }),
};

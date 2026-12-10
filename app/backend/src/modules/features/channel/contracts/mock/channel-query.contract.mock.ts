import { ChannelQueryContract } from '../channel-query.contract';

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

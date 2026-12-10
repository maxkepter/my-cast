export interface ChannelStats {
  followersCount: number;
  videosCount: number;
  totalViews?: number;
}

export interface SocialLinks {
  youtube?: string;
  twitter?: string;
  facebook?: string;
  website?: string;
  [key: string]: string | undefined;
}

export interface ChannelDetailRes {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  stats: ChannelStats;
  socialLinks?: SocialLinks;
  isFollowedByViewer?: boolean;
}

export interface SubscribedChannelRes {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  followersCount: number;
  totalVideos: number;
  followedAt: string;
}

export interface FollowStatusRes {
  channelId: string;
  isFollowing: boolean;
  followersCount: number;
}

export interface UpdateChannelReq {
  name?: string;
  bio?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  socialLinks?: Record<string, string>;
}

export interface ChannelServiceContract {
  getMyChannel(): Promise<ChannelDetailRes>;
  getSubscriptions(): Promise<SubscribedChannelRes[]>;
  getChannel(identifier: string): Promise<ChannelDetailRes>;
  updateChannel(
    channelId: string,
    req: UpdateChannelReq,
  ): Promise<ChannelDetailRes>;
  followChannel(channelId: string): Promise<FollowStatusRes>;
  unfollowChannel(channelId: string): Promise<FollowStatusRes>;
}

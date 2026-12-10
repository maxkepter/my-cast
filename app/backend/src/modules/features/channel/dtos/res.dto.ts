import type { Channel } from '../domain/entities/channel.entity';
import type { SocialLinks } from '../domain/value-objects/social-links.vo';

function flattenSocialLinks(
  links?: SocialLinks,
): Record<string, string> | undefined {
  if (!links) return undefined;
  const record: Record<string, string> = {};
  if (links.youtube) record.youtube = links.youtube;
  if (links.twitter) record.twitter = links.twitter;
  if (links.facebook) record.facebook = links.facebook;
  if (links.website) record.website = links.website;
  if (links.others) {
    for (const [key, val] of Object.entries(links.others)) {
      if (val) record[key] = val;
    }
  }
  return Object.keys(record).length > 0 ? record : undefined;
}

export class ChannelStatsRes {
  followersCount!: number;
  videosCount!: number;
  totalViews?: number;

  static of(
    followersCount: number,
    videosCount: number,
    totalViews = 0,
  ): ChannelStatsRes {
    const res = new ChannelStatsRes();
    res.followersCount = followersCount;
    res.videosCount = videosCount;
    res.totalViews = totalViews;
    return res;
  }
}

export class ChannelDetailRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  bio!: string;
  avatarUrl!: string;
  bannerUrl!: string;
  stats!: ChannelStatsRes;
  socialLinks?: Record<string, string>;
  isFollowedByViewer?: boolean;

  static of(channel: Channel, isFollowedByViewer = false): ChannelDetailRes {
    const res = new ChannelDetailRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.bio = channel.bio ?? '';
    res.avatarUrl = channel.avatarUrl ?? '';
    res.bannerUrl = channel.bannerUrl ?? '';
    res.stats = ChannelStatsRes.of(
      channel.followersCount ?? channel.stats?.followersCount ?? 0,
      channel.totalVideos ?? channel.stats?.totalVideos ?? 0,
      channel.totalViews ?? channel.stats?.totalViews ?? 0,
    );
    res.socialLinks = flattenSocialLinks(channel.socialLinks);
    res.isFollowedByViewer = isFollowedByViewer;
    return res;
  }
}

export class FollowStatusRes {
  channelId!: string;
  isFollowing!: boolean;
  followersCount!: number;

  static of(
    channelId: string,
    isFollowing: boolean,
    followersCount: number,
  ): FollowStatusRes {
    const res = new FollowStatusRes();
    res.channelId = channelId;
    res.isFollowing = isFollowing;
    res.followersCount = followersCount;
    return res;
  }
}

export class SubscribedChannelRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;
  followersCount!: number;
  totalVideos!: number;
  followedAt!: Date;

  static of(params: {
    channelId: string;
    ownerId: string;
    name: string;
    handle: string;
    avatarUrl: string;
    followersCount: number;
    totalVideos: number;
    followedAt: Date;
  }): SubscribedChannelRes {
    const res = new SubscribedChannelRes();
    res.channelId = params.channelId;
    res.ownerId = params.ownerId;
    res.name = params.name;
    res.handle = params.handle;
    res.avatarUrl = params.avatarUrl;
    res.followersCount = params.followersCount;
    res.totalVideos = params.totalVideos;
    res.followedAt = params.followedAt;
    return res;
  }
}

import type { Channel } from '../domain/entities/channel.entity';
import { ChannelStatus } from '../domain/enums/channel-status.enum';

export const CHANNEL_QUERY_CONTRACT = Symbol('CHANNEL_QUERY_CONTRACT');

export class ChannelBasicInfoRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  isActive!: boolean;

  static of(channel: Channel): ChannelBasicInfoRes {
    const res = new ChannelBasicInfoRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.isActive = channel.status === ChannelStatus.ACTIVE;
    return res;
  }
}

export class ChannelSummaryRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;
  isActive!: boolean;

  static of(channel: Channel): ChannelSummaryRes {
    const res = new ChannelSummaryRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.avatarUrl = channel.avatarUrl ?? '';
    res.isActive = channel.status === ChannelStatus.ACTIVE;
    return res;
  }
}

export class ChannelWatchSummaryRes extends ChannelSummaryRes {
  followersCount!: number;
  isFollowedByViewer!: boolean;

  static of(
    channel: Channel,
    isFollowedByViewer = false,
  ): ChannelWatchSummaryRes {
    const res = new ChannelWatchSummaryRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.avatarUrl = channel.avatarUrl ?? '';
    res.isActive = channel.status === ChannelStatus.ACTIVE;
    res.followersCount = channel.followersCount ?? 0;
    res.isFollowedByViewer = isFollowedByViewer;
    return res;
  }
}

export interface ChannelQueryContract {
  getChannelBasicInfo(channelId: string): Promise<ChannelBasicInfoRes | null>;
  isOwnerOfChannel(channelId: string, userId: string): Promise<boolean>;
  getSubscribedOwnerIds(followerId: string): Promise<string[]>;
  getChannelsByOwnerIds(ownerIds: string[]): Promise<ChannelSummaryRes[]>;
  getChannelByOwnerId(ownerId: string): Promise<ChannelSummaryRes | null>;
  getChannelDetailByOwnerId(
    ownerId: string,
    viewerId?: string | null,
  ): Promise<ChannelWatchSummaryRes | null>;
}

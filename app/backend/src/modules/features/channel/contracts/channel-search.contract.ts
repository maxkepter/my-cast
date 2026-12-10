import type { Channel } from '../domain/entities/channel.entity';

export const CHANNEL_SEARCH_CONTRACT = Symbol('CHANNEL_SEARCH_CONTRACT');

export class SearchChannelCandidateRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  bio!: string;
  avatarUrl!: string;
  followersCount!: number;
  totalVideos!: number;
  totalViews!: number;
  createdAt!: Date;
  isFollowedByViewer?: boolean;

  static of(
    channel: Channel,
    isFollowedByViewer = false,
  ): SearchChannelCandidateRes {
    const res = new SearchChannelCandidateRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.bio = channel.bio ?? '';
    res.avatarUrl = channel.avatarUrl ?? '';
    res.followersCount = channel.followersCount ?? 0;
    res.totalVideos = channel.totalVideos ?? 0;
    res.totalViews = channel.totalViews ?? 0;
    res.createdAt = channel.createdAt;
    res.isFollowedByViewer = isFollowedByViewer;
    return res;
  }
}

export class ChannelSearchReq {
  query!: string;
  tokens!: string[];
  limit!: number;
  viewerId?: string | null;
}

export interface ChannelSearchContract {
  searchActiveChannels(
    params: ChannelSearchReq,
  ): Promise<SearchChannelCandidateRes[]>;
}

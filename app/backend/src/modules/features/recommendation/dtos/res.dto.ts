import {
  HomeFeedMode,
  RecommendationSourceTag,
} from '../domain/enums/recommendation.enum';

export class RecommendedChannelRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;

  static of(params: {
    channelId: string;
    ownerId: string;
    name: string;
    handle: string;
    avatarUrl: string;
  }): RecommendedChannelRes {
    const res = new RecommendedChannelRes();
    res.channelId = params.channelId;
    res.ownerId = params.ownerId;
    res.name = params.name;
    res.handle = params.handle;
    res.avatarUrl = params.avatarUrl;
    return res;
  }
}

export class RecommendedVideoItemRes {
  videoId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  thumbnail!: string;
  views!: number;
  views7d!: number;
  likesCount!: number;
  sharesCount!: number;
  durationSeconds!: number | null;
  createdAt!: string;
  watchedAt?: string | null;
  source!: RecommendationSourceTag;
  channel!: RecommendedChannelRes | null;

  static of(params: {
    videoId: string;
    authorId: string;
    title: string;
    description: string;
    thumbnail: string;
    views: number;
    views7d: number;
    likesCount: number;
    sharesCount: number;
    durationSeconds: number | null;
    createdAt: string;
    watchedAt?: string | null;
    source: RecommendationSourceTag;
    channel: RecommendedChannelRes | null;
  }): RecommendedVideoItemRes {
    const res = new RecommendedVideoItemRes();
    res.videoId = params.videoId;
    res.authorId = params.authorId;
    res.title = params.title;
    res.description = params.description;
    res.thumbnail = params.thumbnail;
    res.views = params.views;
    res.views7d = params.views7d;
    res.likesCount = params.likesCount;
    res.sharesCount = params.sharesCount;
    res.durationSeconds = params.durationSeconds;
    res.createdAt = params.createdAt;
    if (params.watchedAt !== undefined) {
      res.watchedAt = params.watchedAt;
    }
    res.source = params.source;
    res.channel = params.channel;
    return res;
  }
}

export class HomeRecommendationRes {
  isAuthenticated!: boolean;
  feedMode!: HomeFeedMode;
  feed!: RecommendedVideoItemRes[];
  recentHistory!: RecommendedVideoItemRes[];

  static of(params: {
    isAuthenticated: boolean;
    feedMode: HomeFeedMode;
    feed: RecommendedVideoItemRes[];
    recentHistory: RecommendedVideoItemRes[];
  }): HomeRecommendationRes {
    const res = new HomeRecommendationRes();
    res.isAuthenticated = params.isAuthenticated;
    res.feedMode = params.feedMode;
    res.feed = params.feed;
    res.recentHistory = params.recentHistory;
    return res;
  }
}

export class WatchRecommendationRes {
  currentVideoId!: string;
  channelOwnerId!: string;
  total!: number;
  items!: RecommendedVideoItemRes[];

  static of(params: {
    currentVideoId: string;
    channelOwnerId: string;
    total: number;
    items: RecommendedVideoItemRes[];
  }): WatchRecommendationRes {
    const res = new WatchRecommendationRes();
    res.currentVideoId = params.currentVideoId;
    res.channelOwnerId = params.channelOwnerId;
    res.total = params.total;
    res.items = params.items;
    return res;
  }
}

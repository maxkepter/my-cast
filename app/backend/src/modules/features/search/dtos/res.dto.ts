import { ChannelSummaryRes } from '../../channel/contracts/channel-query.contract';
import { SearchChannelCandidateRes } from '../../channel/contracts/channel-search.contract';
import {
  SearchPlaylistCandidateRes,
  SearchVideoCandidateRes,
} from '../../video/contracts/video-search.contract';
import { SearchResultType } from '../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../domain/enums/search-sort-by.enum';

export class SearchChannelSummaryRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;

  static of(
    summary?: ChannelSummaryRes | null,
  ): SearchChannelSummaryRes | null {
    if (!summary) {
      return null;
    }
    const dto = new SearchChannelSummaryRes();
    dto.channelId = summary.channelId;
    dto.ownerId = summary.ownerId;
    dto.name = summary.name;
    dto.handle = summary.handle;
    dto.avatarUrl = summary.avatarUrl;
    return dto;
  }
}

export class SearchVideoItemRes {
  videoId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  thumbnailUrl!: string;
  views!: number;
  likesCount!: number;
  sharesCount!: number;
  durationSeconds!: number | null;
  createdAt!: Date | string;
  channel!: SearchChannelSummaryRes | null;

  static of(
    video: SearchVideoCandidateRes,
    channelSummary?: ChannelSummaryRes | null,
  ): SearchVideoItemRes {
    const dto = new SearchVideoItemRes();
    dto.videoId = video.videoId;
    dto.authorId = video.authorId;
    dto.title = video.title;
    dto.description = video.description;
    dto.thumbnailUrl = video.thumbnailUrl;
    dto.views = video.views;
    dto.likesCount = video.likesCount;
    dto.sharesCount = video.sharesCount;
    dto.durationSeconds = video.durationSeconds;
    dto.createdAt = video.createdAt;
    dto.channel = SearchChannelSummaryRes.of(channelSummary);
    return dto;
  }
}

export class SearchPlaylistItemRes {
  playlistId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  videoCount!: number;
  thumbnailUrl!: string;
  createdAt!: Date | string;
  updatedAt!: Date | string;
  channel!: SearchChannelSummaryRes | null;

  static of(
    playlist: SearchPlaylistCandidateRes,
    channelSummary?: ChannelSummaryRes | null,
  ): SearchPlaylistItemRes {
    const dto = new SearchPlaylistItemRes();
    dto.playlistId = playlist.playlistId;
    dto.authorId = playlist.authorId;
    dto.title = playlist.title;
    dto.description = playlist.description;
    dto.videoCount = playlist.videoCount;
    dto.thumbnailUrl = playlist.thumbnailUrl;
    dto.createdAt = playlist.createdAt;
    dto.updatedAt = playlist.updatedAt;
    dto.channel = SearchChannelSummaryRes.of(channelSummary);
    return dto;
  }
}

export class SearchChannelItemRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  bio!: string;
  avatarUrl!: string;
  followersCount!: number;
  totalVideos!: number;
  totalViews!: number;
  createdAt!: Date | string;
  isFollowedByViewer!: boolean;

  static of(
    channel: SearchChannelCandidateRes | SearchChannelItemRes,
    isFollowedByViewerOverride?: boolean,
  ): SearchChannelItemRes {
    const dto = new SearchChannelItemRes();
    dto.channelId = channel.channelId;
    dto.ownerId = channel.ownerId;
    dto.name = channel.name;
    dto.handle = channel.handle;
    dto.bio = channel.bio;
    dto.avatarUrl = channel.avatarUrl;
    dto.followersCount = channel.followersCount;
    dto.totalVideos = channel.totalVideos;
    dto.totalViews = channel.totalViews;
    dto.createdAt = channel.createdAt;
    dto.isFollowedByViewer =
      isFollowedByViewerOverride !== undefined
        ? isFollowedByViewerOverride
        : Boolean(channel.isFollowedByViewer);
    return dto;
  }
}

export class SearchResultItemRes {
  itemType!: 'VIDEO' | 'PLAYLIST' | 'CHANNEL';
  score!: number;
  video?: SearchVideoItemRes;
  playlist?: SearchPlaylistItemRes;
  channel?: SearchChannelItemRes;

  static of(params: {
    itemType: 'VIDEO' | 'PLAYLIST' | 'CHANNEL';
    score: number;
    video?: SearchVideoItemRes;
    playlist?: SearchPlaylistItemRes;
    channel?: SearchChannelItemRes;
  }): SearchResultItemRes {
    const dto = new SearchResultItemRes();
    dto.itemType = params.itemType;
    dto.score = params.score;
    if (params.video !== undefined) {
      dto.video = params.video;
    }
    if (params.playlist !== undefined) {
      dto.playlist = params.playlist;
    }
    if (params.channel !== undefined) {
      dto.channel = params.channel;
    }
    return dto;
  }
}

export class SearchCountsRes {
  all!: number;
  videos!: number;
  playlists!: number;
  channels!: number;

  static of(counts: {
    all: number;
    videos: number;
    playlists: number;
    channels: number;
  }): SearchCountsRes {
    const dto = new SearchCountsRes();
    dto.all = counts.all;
    dto.videos = counts.videos;
    dto.playlists = counts.playlists;
    dto.channels = counts.channels;
    return dto;
  }
}

export class SearchRes {
  query!: string;
  type!: SearchResultType;
  sort!: SearchSortBy;
  page!: number;
  size!: number;
  total!: number;
  hasMore!: boolean;
  counts!: SearchCountsRes;
  items!: SearchResultItemRes[];

  static of(params: {
    query: string;
    type: SearchResultType;
    sort: SearchSortBy;
    page: number;
    size: number;
    total: number;
    hasMore: boolean;
    counts: SearchCountsRes;
    items: SearchResultItemRes[];
  }): SearchRes {
    const dto = new SearchRes();
    dto.query = params.query;
    dto.type = params.type;
    dto.sort = params.sort;
    dto.page = params.page;
    dto.size = params.size;
    dto.total = params.total;
    dto.hasMore = params.hasMore;
    dto.counts = params.counts;
    dto.items = params.items;
    return dto;
  }
}

export class SearchSuggestionItemRes {
  type!: 'CHANNEL' | 'VIDEO' | 'PLAYLIST';
  entityId!: string;
  text!: string;
  subtitle!: string;
  thumbnailUrl!: string;
  targetHref!: string;

  static of(params: {
    type: 'CHANNEL' | 'VIDEO' | 'PLAYLIST';
    entityId: string;
    text: string;
    subtitle: string;
    thumbnailUrl: string;
    targetHref: string;
  }): SearchSuggestionItemRes {
    const dto = new SearchSuggestionItemRes();
    dto.type = params.type;
    dto.entityId = params.entityId;
    dto.text = params.text;
    dto.subtitle = params.subtitle;
    dto.thumbnailUrl = params.thumbnailUrl;
    dto.targetHref = params.targetHref;
    return dto;
  }
}

export class SearchSuggestionsRes {
  query!: string;
  suggestions!: SearchSuggestionItemRes[];

  static of(
    query: string,
    suggestions: SearchSuggestionItemRes[],
  ): SearchSuggestionsRes {
    const dto = new SearchSuggestionsRes();
    dto.query = query;
    dto.suggestions = suggestions;
    return dto;
  }
}

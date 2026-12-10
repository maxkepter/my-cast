import { ChannelSummary } from '../../channel/contracts/channel-query.contract';
import { SearchChannelCandidate } from '../../channel/contracts/channel-search.contract';
import {
  SearchPlaylistCandidate,
  SearchVideoCandidate,
} from '../../video/contracts/video-search.contract';
import { SearchResultType } from '../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../domain/enums/search-sort-by.enum';

export class SearchChannelSummaryResDto {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;

  static of(
    summary?: ChannelSummary | null,
  ): SearchChannelSummaryResDto | null {
    if (!summary) {
      return null;
    }
    const dto = new SearchChannelSummaryResDto();
    dto.channelId = summary.channelId;
    dto.ownerId = summary.ownerId;
    dto.name = summary.name;
    dto.handle = summary.handle;
    dto.avatarUrl = summary.avatarUrl;
    return dto;
  }
}

export class SearchVideoItemResDto {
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
  channel!: SearchChannelSummaryResDto | null;

  static of(
    video: SearchVideoCandidate,
    channelSummary?: ChannelSummary | null,
  ): SearchVideoItemResDto {
    const dto = new SearchVideoItemResDto();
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
    dto.channel = SearchChannelSummaryResDto.of(channelSummary);
    return dto;
  }
}

export class SearchPlaylistItemResDto {
  playlistId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  videoCount!: number;
  thumbnailUrl!: string;
  createdAt!: Date | string;
  updatedAt!: Date | string;
  channel!: SearchChannelSummaryResDto | null;

  static of(
    playlist: SearchPlaylistCandidate,
    channelSummary?: ChannelSummary | null,
  ): SearchPlaylistItemResDto {
    const dto = new SearchPlaylistItemResDto();
    dto.playlistId = playlist.playlistId;
    dto.authorId = playlist.authorId;
    dto.title = playlist.title;
    dto.description = playlist.description;
    dto.videoCount = playlist.videoCount;
    dto.thumbnailUrl = playlist.thumbnailUrl;
    dto.createdAt = playlist.createdAt;
    dto.updatedAt = playlist.updatedAt;
    dto.channel = SearchChannelSummaryResDto.of(channelSummary);
    return dto;
  }
}

export class SearchChannelItemResDto {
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
    channel: SearchChannelCandidate | SearchChannelItemResDto,
    isFollowedByViewerOverride?: boolean,
  ): SearchChannelItemResDto {
    const dto = new SearchChannelItemResDto();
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

export class SearchResultItemResDto {
  itemType!: 'VIDEO' | 'PLAYLIST' | 'CHANNEL';
  score!: number;
  video?: SearchVideoItemResDto;
  playlist?: SearchPlaylistItemResDto;
  channel?: SearchChannelItemResDto;

  static of(params: {
    itemType: 'VIDEO' | 'PLAYLIST' | 'CHANNEL';
    score: number;
    video?: SearchVideoItemResDto;
    playlist?: SearchPlaylistItemResDto;
    channel?: SearchChannelItemResDto;
  }): SearchResultItemResDto {
    const dto = new SearchResultItemResDto();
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

export class SearchCountsResDto {
  all!: number;
  videos!: number;
  playlists!: number;
  channels!: number;

  static of(counts: {
    all: number;
    videos: number;
    playlists: number;
    channels: number;
  }): SearchCountsResDto {
    const dto = new SearchCountsResDto();
    dto.all = counts.all;
    dto.videos = counts.videos;
    dto.playlists = counts.playlists;
    dto.channels = counts.channels;
    return dto;
  }
}

export class SearchResDto {
  query!: string;
  type!: SearchResultType;
  sort!: SearchSortBy;
  page!: number;
  size!: number;
  total!: number;
  hasMore!: boolean;
  counts!: SearchCountsResDto;
  items!: SearchResultItemResDto[];

  static of(params: {
    query: string;
    type: SearchResultType;
    sort: SearchSortBy;
    page: number;
    size: number;
    total: number;
    hasMore: boolean;
    counts: SearchCountsResDto;
    items: SearchResultItemResDto[];
  }): SearchResDto {
    const dto = new SearchResDto();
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

export class SearchSuggestionItemResDto {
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
  }): SearchSuggestionItemResDto {
    const dto = new SearchSuggestionItemResDto();
    dto.type = params.type;
    dto.entityId = params.entityId;
    dto.text = params.text;
    dto.subtitle = params.subtitle;
    dto.thumbnailUrl = params.thumbnailUrl;
    dto.targetHref = params.targetHref;
    return dto;
  }
}

export class SearchSuggestionsResDto {
  query!: string;
  suggestions!: SearchSuggestionItemResDto[];

  static of(
    query: string,
    suggestions: SearchSuggestionItemResDto[],
  ): SearchSuggestionsResDto {
    const dto = new SearchSuggestionsResDto();
    dto.query = query;
    dto.suggestions = suggestions;
    return dto;
  }
}

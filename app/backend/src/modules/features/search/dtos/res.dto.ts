import { SearchResultType } from '../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../domain/enums/search-sort-by.enum';

export interface SearchChannelSummaryResDto {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  avatarUrl: string;
}

export interface SearchVideoItemResDto {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: Date | string;
  channel: SearchChannelSummaryResDto | null;
}

export interface SearchPlaylistItemResDto {
  playlistId: string;
  authorId: string;
  title: string;
  description: string;
  videoCount: number;
  thumbnailUrl: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  channel: SearchChannelSummaryResDto | null;
}

export interface SearchChannelItemResDto {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  bio: string;
  avatarUrl: string;
  followersCount: number;
  totalVideos: number;
  totalViews: number;
  createdAt: Date | string;
  isFollowedByViewer: boolean;
}

export interface SearchResultItemResDto {
  itemType: 'VIDEO' | 'PLAYLIST' | 'CHANNEL';
  score: number;
  video?: SearchVideoItemResDto;
  playlist?: SearchPlaylistItemResDto;
  channel?: SearchChannelItemResDto;
}

export interface SearchCountsResDto {
  all: number;
  videos: number;
  playlists: number;
  channels: number;
}

export interface SearchResDto {
  query: string;
  type: SearchResultType;
  sort: SearchSortBy;
  page: number;
  size: number;
  total: number;
  hasMore: boolean;
  counts: SearchCountsResDto;
  items: SearchResultItemResDto[];
}

export interface SearchSuggestionItemResDto {
  type: 'CHANNEL' | 'VIDEO' | 'PLAYLIST';
  entityId: string;
  text: string;
  subtitle: string;
  thumbnailUrl: string;
  targetHref: string;
}

export interface SearchSuggestionsResDto {
  query: string;
  suggestions: SearchSuggestionItemResDto[];
}

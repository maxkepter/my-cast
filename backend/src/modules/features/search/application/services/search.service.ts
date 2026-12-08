import { Inject, Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  CACHE_SERVICE,
  CacheService,
} from '../../../../core/cache/application/interface/cache-service.interface';
import {
  CHANNEL_QUERY_CONTRACT,
  ChannelQueryContract,
  ChannelSummary,
} from '../../../channel/contracts/channel-query.contract';
import {
  CHANNEL_SEARCH_CONTRACT,
  ChannelSearchContract,
  SearchChannelCandidate,
} from '../../../channel/contracts/channel-search.contract';
import {
  SearchPlaylistCandidate,
  SearchVideoCandidate,
  VIDEO_SEARCH_CONTRACT,
  VideoSearchContract,
} from '../../../video/contracts/video-search.contract';
import { GetSearchSuggestionsUseCase } from '../usecases/get-search-suggestions.usecase';
import { SearchCatalogUseCase } from '../usecases/search-catalog.usecase';
import { SearchResultType } from '../../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../../domain/enums/search-sort-by.enum';
import { SearchExecutedEvent } from '../../domain/events/search-executed.event';
import {
  RankedChannelItem,
  RankedPlaylistItem,
  RankedVideoItem,
  SearchRankingService,
} from '../../domain/services/search-ranking.service';
import { SearchQueryTerm } from '../../domain/value-objects/search-query-term.vo';
import { SearchQueryReqDto, SearchSuggestionsReqDto } from '../../dtos/req.dto';
import {
  SearchChannelSummaryResDto,
  SearchResDto,
  SearchResultItemResDto,
  SearchSuggestionsResDto,
} from '../../dtos/res.dto';

const SEARCH_CACHE_TTL_SECONDS = 30;

@Injectable()
export class SearchService
  implements SearchCatalogUseCase, GetSearchSuggestionsUseCase
{
  constructor(
    @Inject(VIDEO_SEARCH_CONTRACT)
    private readonly videoSearchContract: VideoSearchContract,
    @Inject(CHANNEL_SEARCH_CONTRACT)
    private readonly channelSearchContract: ChannelSearchContract,
    @Inject(CHANNEL_QUERY_CONTRACT)
    private readonly channelQueryContract: ChannelQueryContract,
    private readonly rankingService: SearchRankingService,
    @Optional()
    @Inject(CACHE_SERVICE)
    private readonly cacheService: CacheService | null = null,
    @Optional()
    private readonly eventEmitter?: EventEmitter2,
  ) {}

  async search(
    req: SearchQueryReqDto,
    viewerId?: string | null,
  ): Promise<SearchResDto> {
    const term = SearchQueryTerm.from(req.q);
    const type = req.type ?? SearchResultType.ALL;
    const sort = req.sort ?? SearchSortBy.RELEVANCE;
    const page = Math.max(1, Number(req.page ?? 1));
    const size = Math.min(50, Math.max(1, Number(req.size ?? 20)));
    const normalizedViewerId = viewerId ?? null;

    const cacheKey = `search:v1:results:${type}:${sort}:p${page}:s${size}:${term.cacheKey}`;
    const cached = await this.safeCacheGet<SearchResDto>(cacheKey);

    if (cached) {
      const hydrated = await this.hydrateViewerFollowStatus(
        cached,
        term,
        normalizedViewerId,
      );
      this.emitSearchExecuted(term.raw, type, hydrated.total, normalizedViewerId);
      return hydrated;
    }

    const candidateLimit = type === SearchResultType.ALL ? 60 : 100;

    const [channelCandidates, videoCandidates, playlistCandidates] =
      await Promise.all([
        type === SearchResultType.ALL || type === SearchResultType.CHANNEL
          ? this.channelSearchContract.searchActiveChannels({
              query: term.raw,
              tokens: term.tokens,
              limit: candidateLimit,
              viewerId: normalizedViewerId,
            })
          : Promise.resolve<SearchChannelCandidate[]>([]),
        type === SearchResultType.ALL || type === SearchResultType.VIDEO
          ? this.videoSearchContract.searchPublicVideos({
              query: term.raw,
              tokens: term.tokens,
              limit: candidateLimit,
            })
          : Promise.resolve<SearchVideoCandidate[]>([]),
        type === SearchResultType.ALL || type === SearchResultType.PLAYLIST
          ? this.videoSearchContract.searchPublicPlaylists({
              query: term.raw,
              tokens: term.tokens,
              limit: candidateLimit,
            })
          : Promise.resolve<SearchPlaylistCandidate[]>([]),
      ]);

    const authorIds = Array.from(
      new Set([
        ...videoCandidates.map((v) => v.authorId),
        ...playlistCandidates.map((p) => p.authorId),
      ].filter(Boolean)),
    );

    const channelMap = await this.loadChannelSummaryMap(authorIds);
    const now = new Date();

    const rankedChannels: RankedChannelItem[] = channelCandidates.map((ch) => ({
      itemType: 'CHANNEL',
      score: this.rankingService.scoreChannel(ch, term),
      popularity: Number(ch.totalViews ?? ch.followersCount ?? 0),
      createdAtMs: new Date(ch.createdAt).getTime(),
      channel: {
        channelId: ch.channelId,
        ownerId: ch.ownerId,
        name: ch.name,
        handle: ch.handle,
        bio: ch.bio,
        avatarUrl: ch.avatarUrl,
        followersCount: ch.followersCount,
        totalVideos: ch.totalVideos,
        totalViews: ch.totalViews,
        createdAt: ch.createdAt,
        isFollowedByViewer: Boolean(ch.isFollowedByViewer),
      },
    }));

    const rankedVideos: RankedVideoItem[] = videoCandidates
      .filter((v) => {
        const ch = channelMap.get(v.authorId);
        return !ch || ch.isActive;
      })
      .map((v) => ({
        itemType: 'VIDEO',
        score: this.rankingService.scoreVideo(v, term, now),
        popularity: Number(v.views ?? 0),
        createdAtMs: new Date(v.createdAt).getTime(),
        video: {
          videoId: v.videoId,
          authorId: v.authorId,
          title: v.title,
          description: v.description,
          thumbnailUrl: v.thumbnailUrl,
          views: v.views,
          likesCount: v.likesCount,
          sharesCount: v.sharesCount,
          durationSeconds: v.durationSeconds,
          createdAt: v.createdAt,
          channel: this.toChannelSummaryDto(channelMap.get(v.authorId)),
        },
      }));

    const rankedPlaylists: RankedPlaylistItem[] = playlistCandidates
      .filter((p) => {
        const ch = channelMap.get(p.authorId);
        return !ch || ch.isActive;
      })
      .map((p) => ({
        itemType: 'PLAYLIST',
        score: this.rankingService.scorePlaylist(p, term),
        popularity: Number(p.videoCount ?? 0),
        createdAtMs: new Date(p.updatedAt ?? p.createdAt).getTime(),
        playlist: {
          playlistId: p.playlistId,
          authorId: p.authorId,
          title: p.title,
          description: p.description,
          videoCount: p.videoCount,
          thumbnailUrl: p.thumbnailUrl,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          channel: this.toChannelSummaryDto(channelMap.get(p.authorId)),
        },
      }));

    let orderedItems: SearchResultItemResDto[];
    if (type === SearchResultType.ALL) {
      orderedItems = this.rankingService.composeAllTabResults(
        rankedChannels,
        rankedVideos,
        rankedPlaylists,
        sort,
      );
    } else if (type === SearchResultType.CHANNEL) {
      orderedItems = this.rankingService
        .sortItems(rankedChannels, sort)
        .map((item) => this.rankingService.toResultItemDto(item));
    } else if (type === SearchResultType.VIDEO) {
      orderedItems = this.rankingService
        .sortItems(rankedVideos, sort)
        .map((item) => this.rankingService.toResultItemDto(item));
    } else {
      orderedItems = this.rankingService
        .sortItems(rankedPlaylists, sort)
        .map((item) => this.rankingService.toResultItemDto(item));
    }

    const counts = {
      all: rankedChannels.length + rankedVideos.length + rankedPlaylists.length,
      videos: rankedVideos.length,
      playlists: rankedPlaylists.length,
      channels: rankedChannels.length,
    };

    const total = orderedItems.length;
    const offset = (page - 1) * size;
    const pagedItems = orderedItems.slice(offset, offset + size);
    const hasMore = offset + pagedItems.length < total;

    const response: SearchResDto = {
      query: term.raw,
      type,
      sort,
      page,
      size,
      total,
      hasMore,
      counts,
      items: pagedItems,
    };

    await this.safeCacheSet(
      cacheKey,
      this.stripViewerFollowStatus(response),
      SEARCH_CACHE_TTL_SECONDS,
    );

    this.emitSearchExecuted(term.raw, type, total, normalizedViewerId);
    return response;
  }

  async getSuggestions(
    req: SearchSuggestionsReqDto,
  ): Promise<SearchSuggestionsResDto> {
    const rawInput = (req.q ?? '').trim();
    if (!rawInput) {
      return { query: '', suggestions: [] };
    }

    const term = SearchQueryTerm.from(rawInput);
    const limit = Math.min(15, Math.max(1, Number(req.limit ?? 8)));
    const cacheKey = `search:v1:suggest:${term.cacheKey}:l${limit}`;

    const cached = await this.safeCacheGet<SearchSuggestionsResDto>(cacheKey);
    if (cached) {
      return cached;
    }

    const [channels, videos, playlists] = await Promise.all([
      this.channelSearchContract.searchActiveChannels({
        query: term.raw,
        tokens: term.tokens,
        limit: 4,
        viewerId: null,
      }),
      this.videoSearchContract.searchPublicVideos({
        query: term.raw,
        tokens: term.tokens,
        limit: 8,
      }),
      this.videoSearchContract.searchPublicPlaylists({
        query: term.raw,
        tokens: term.tokens,
        limit: 4,
      }),
    ]);

    const authorIds = Array.from(
      new Set([
        ...videos.map((v) => v.authorId),
        ...playlists.map((p) => p.authorId),
      ].filter(Boolean)),
    );
    const channelMap = await this.loadChannelSummaryMap(authorIds);

    const activeVideos = videos.filter((v) => {
      const ch = channelMap.get(v.authorId);
      return !ch || ch.isActive;
    });
    const activePlaylists = playlists.filter((p) => {
      const ch = channelMap.get(p.authorId);
      return !ch || ch.isActive;
    });

    const suggestions = this.rankingService.buildSuggestions(
      channels,
      activeVideos,
      activePlaylists,
      term,
      limit,
    );

    const response: SearchSuggestionsResDto = {
      query: term.raw,
      suggestions,
    };

    await this.safeCacheSet(cacheKey, response, SEARCH_CACHE_TTL_SECONDS);
    return response;
  }

  private async loadChannelSummaryMap(
    ownerIds: string[],
  ): Promise<Map<string, ChannelSummary>> {
    const map = new Map<string, ChannelSummary>();
    if (ownerIds.length === 0) {
      return map;
    }

    const summaries =
      await this.channelQueryContract.getChannelsByOwnerIds(ownerIds);
    for (const summary of summaries) {
      map.set(summary.ownerId, summary);
    }
    return map;
  }

  private toChannelSummaryDto(
    summary?: ChannelSummary,
  ): SearchChannelSummaryResDto | null {
    if (!summary) {
      return null;
    }
    return {
      channelId: summary.channelId,
      ownerId: summary.ownerId,
      name: summary.name,
      handle: summary.handle,
      avatarUrl: summary.avatarUrl,
    };
  }

  private stripViewerFollowStatus(response: SearchResDto): SearchResDto {
    return {
      ...response,
      items: response.items.map((item) =>
        item.itemType === 'CHANNEL' && item.channel
          ? {
              ...item,
              channel: {
                ...item.channel,
                isFollowedByViewer: false,
              },
            }
          : item,
      ),
    };
  }

  private async hydrateViewerFollowStatus(
    cached: SearchResDto,
    term: SearchQueryTerm,
    viewerId: string | null,
  ): Promise<SearchResDto> {
    if (!viewerId) {
      return this.stripViewerFollowStatus(cached);
    }

    const hasChannelItems = cached.items.some(
      (item) => item.itemType === 'CHANNEL' && item.channel,
    );
    if (!hasChannelItems) {
      return cached;
    }

    const viewerChannels =
      await this.channelSearchContract.searchActiveChannels({
        query: term.raw,
        tokens: term.tokens,
        limit: 100,
        viewerId,
      });

    const followMap = new Map<string, boolean>();
    for (const ch of viewerChannels) {
      followMap.set(ch.channelId, Boolean(ch.isFollowedByViewer));
    }

    return {
      ...cached,
      items: cached.items.map((item) =>
        item.itemType === 'CHANNEL' && item.channel
          ? {
              ...item,
              channel: {
                ...item.channel,
                isFollowedByViewer:
                  followMap.get(item.channel.channelId) ?? false,
              },
            }
          : item,
      ),
    };
  }

  private async safeCacheGet<T>(key: string): Promise<T | null> {
    if (!this.cacheService) {
      return null;
    }
    try {
      return await this.cacheService.get<T>(key);
    } catch {
      return null;
    }
  }

  private async safeCacheSet(
    key: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    if (!this.cacheService) {
      return;
    }
    try {
      await this.cacheService.set(key, value, ttlSeconds);
    } catch {
      // Cache failures must not block search responses
    }
  }

  private emitSearchExecuted(
    query: string,
    resultType: SearchResultType,
    totalResults: number,
    userId: string | null,
  ): void {
    try {
      this.eventEmitter?.emit(
        'search.executed',
        new SearchExecutedEvent(query, resultType, totalResults, userId),
      );
    } catch {
      // Non-blocking analytics event
    }
  }
}

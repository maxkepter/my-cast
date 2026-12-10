import { SearchResultType } from '../../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../../domain/enums/search-sort-by.enum';
import { SearchQueryReqDto, SearchSuggestionsReqDto } from '../../dtos/req.dto';
import {
  SearchChannelItemResDto,
  SearchCountsResDto,
  SearchResDto,
  SearchResultItemResDto,
  SearchSuggestionItemResDto,
  SearchSuggestionsResDto,
} from '../../dtos/res.dto';
import { SearchContract } from '../search.contract';

export const MockSearchContract: SearchContract = {
  search: async (
    req: SearchQueryReqDto,
    viewerId?: string | null,
  ): Promise<SearchResDto> => {
    const channelItem = SearchChannelItemResDto.of(
      {
        channelId: 'channel-uuid-1',
        ownerId: 'creator-uuid-1',
        name: 'MyCast Tech Studio',
        handle: '@mycasttech',
        bio: 'NestJS, TypeScript, and video streaming engineering.',
        avatarUrl: 'https://cdn.example/avatars/mycasttech.png',
        followersCount: 12500,
        totalVideos: 48,
        totalViews: 450000,
        createdAt: new Date('2025-01-10T00:00:00.000Z'),
        isFollowedByViewer: Boolean(viewerId),
      },
      Boolean(viewerId),
    );

    const items = [
      SearchResultItemResDto.of({
        itemType: 'CHANNEL',
        score: 120,
        channel: channelItem,
      }),
    ];

    return SearchResDto.of({
      query: req.q,
      type: req.type ?? SearchResultType.ALL,
      sort: req.sort ?? SearchSortBy.RELEVANCE,
      page: req.page ?? 1,
      size: req.size ?? 20,
      total: items.length,
      hasMore: false,
      counts: SearchCountsResDto.of({
        all: 1,
        videos: 0,
        playlists: 0,
        channels: 1,
      }),
      items,
    });
  },

  getSuggestions: async (
    req: SearchSuggestionsReqDto,
  ): Promise<SearchSuggestionsResDto> => {
    const query = (req.q ?? '').trim();
    if (!query) {
      return SearchSuggestionsResDto.of('', []);
    }

    return SearchSuggestionsResDto.of(query, [
      SearchSuggestionItemResDto.of({
        type: 'CHANNEL',
        entityId: 'channel-uuid-1',
        text: 'MyCast Tech Studio',
        subtitle: 'Kênh • @mycasttech',
        thumbnailUrl: 'https://cdn.example/avatars/mycasttech.png',
        targetHref: '/channel/%40mycasttech',
      }),
    ]);
  },
};

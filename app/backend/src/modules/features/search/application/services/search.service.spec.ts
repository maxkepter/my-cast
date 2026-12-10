import { describe, expect, it, vi } from 'vitest';
import {
  CacheService,
  MockCacheService,
} from '../../../../core/cache/application/interface/cache-service.interface';
import { ChannelQueryContract } from '../../../channel/contracts/channel-query.contract';
import { MockChannelQueryContract } from '../../../channel/contracts/mock/channel-query.contract.mock';
import { MockChannelSearchContract } from '../../../channel/contracts/mock/channel-search.contract.mock';
import { MockVideoSearchContract } from '../../../video/contracts/mock/video-search.contract.mock';
import { SearchResultType } from '../../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../../domain/enums/search-sort-by.enum';
import { SearchRankingService } from '../../domain/services/search-ranking.service';
import { SearchService } from './search.service';

describe('SearchService', () => {
  const createService = (overrides?: {
    cache?: Partial<CacheService>;
    channelQuery?: Partial<ChannelQueryContract>;
  }) => {
    const cacheMock: CacheService = {
      ...MockCacheService,
      ...overrides?.cache,
    };
    const channelQueryMock: ChannelQueryContract = {
      ...MockChannelQueryContract,
      ...overrides?.channelQuery,
    };
    const rankingService = new SearchRankingService();
    const eventStreamMock = {
      publish: vi.fn().mockResolvedValue(undefined),
    };
    return {
      service: new SearchService(
        MockVideoSearchContract,
        MockChannelSearchContract,
        channelQueryMock,
        rankingService,
        cacheMock,
        eventStreamMock as any,
      ),
      cacheMock,
      channelQueryMock,
      eventStreamMock,
    };
  };

  it('returns ranked channels, videos, and playlists for ALL tab with counts and pagination', async () => {
    const setSpy = vi.fn().mockResolvedValue(undefined);
    const { service } = createService({
      cache: { get: vi.fn().mockResolvedValue(null), set: setSpy },
    });

    const result = await service.search(
      {
        q: 'MyCast',
        type: SearchResultType.ALL,
        sort: SearchSortBy.RELEVANCE,
        page: 1,
        size: 10,
      },
      null,
    );

    expect(result.query).toBe('MyCast');
    expect(result.counts.channels).toBeGreaterThan(0);
    expect(result.counts.videos).toBeGreaterThan(0);
    expect(result.counts.playlists).toBeGreaterThan(0);
    expect(result.counts.all).toBe(
      result.counts.channels + result.counts.videos + result.counts.playlists,
    );
    expect(result.items[0].itemType).toBe('CHANNEL');
    expect(setSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^search:v1:results:ALL:RELEVANCE:p1:s10:/),
      expect.any(Object),
      30,
    );
  });

  it('never leaks isFollowedByViewer across users when cache is hit', async () => {
    const store = new Map<string, unknown>();
    const cache: Partial<CacheService> = {
      get: vi.fn(
        async <T = string>(key: string): Promise<T | null> =>
          (store.get(key) as T | undefined) ?? null,
      ) as CacheService['get'],
      set: vi.fn(async (key: string, val: unknown) => {
        store.set(key, val);
      }),
    };
    const { service } = createService({ cache });

    // User A (creator/authenticated) searches -> channel-uuid-1 isFollowedByViewer = true
    const resUserA = await service.search(
      { q: 'MyCast', type: SearchResultType.CHANNEL },
      'user-a',
    );
    expect(resUserA.items[0].channel?.isFollowedByViewer).toBe(true);

    // Cached entry in Redis must have isFollowedByViewer = false
    const cachedEntry = Array.from(store.values())[0] as typeof resUserA;
    expect(cachedEntry.items[0].channel?.isFollowedByViewer).toBe(false);

    // Guest hits cache -> must receive isFollowedByViewer = false
    const resGuest = await service.search(
      { q: 'MyCast', type: SearchResultType.CHANNEL },
      null,
    );
    expect(resGuest.items[0].channel?.isFollowedByViewer).toBe(false);
  });

  it('excludes videos and playlists belonging to suspended channels', async () => {
    const { service } = createService({
      channelQuery: {
        getChannelsByOwnerIds: vi.fn(async (ownerIds: string[]) =>
          ownerIds.map((ownerId) => ({
            channelId: `ch-${ownerId}`,
            ownerId,
            name: `Channel ${ownerId}`,
            handle: `@${ownerId}`,
            avatarUrl: '',
            isActive: ownerId !== 'creator-uuid-1',
          })),
        ),
      },
    });

    const result = await service.search({
      q: 'MyCast',
      type: SearchResultType.VIDEO,
    });

    expect(
      result.items.every((item) => item.video?.authorId !== 'creator-uuid-1'),
    ).toBe(true);
  });

  it('returns empty suggestions immediately when q is blank', async () => {
    const { service } = createService();
    const res = await service.getSuggestions({ q: '   ', limit: 8 });
    expect(res).toEqual({ query: '', suggestions: [] });
  });

  it('returns cached suggestions with TTL 30s', async () => {
    const setSpy = vi.fn().mockResolvedValue(undefined);
    const { service } = createService({
      cache: { get: vi.fn().mockResolvedValue(null), set: setSpy },
    });

    const res = await service.getSuggestions({ q: 'MyCast', limit: 5 });
    expect(res.query).toBe('MyCast');
    expect(res.suggestions.length).toBeGreaterThan(0);
    expect(res.suggestions.length).toBeLessThanOrEqual(5);
    expect(setSpy).toHaveBeenCalledWith(
      expect.stringMatching(/^search:v1:suggest:.*:l5$/),
      res,
      30,
    );
  });
});

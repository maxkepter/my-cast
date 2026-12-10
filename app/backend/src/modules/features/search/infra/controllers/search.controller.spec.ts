import 'reflect-metadata';
import { PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';
import { SearchService } from '../../application/services/search.service';
import { SearchResultType } from '../../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../../domain/enums/search-sort-by.enum';
import { SearchController } from './search.controller';

describe('SearchController', () => {
  it('registers both search and api/search routes', () => {
    const path = Reflect.getMetadata(PATH_METADATA, SearchController);
    expect(path).toEqual(['search', 'api/search']);
  });

  it('delegates getSuggestions to SearchService', async () => {
    const expected = { query: 'mycast', suggestions: [] };
    const mockService = {
      getSuggestions: vi.fn().mockResolvedValue(expected),
      search: vi.fn(),
    } as unknown as SearchService;

    const controller = new SearchController(mockService);
    const res = await controller.getSuggestions({ q: 'mycast', limit: 6 });

    expect(mockService.getSuggestions).toHaveBeenCalledWith({
      q: 'mycast',
      limit: 6,
    });
    expect(res).toEqual(expected);
  });

  it('delegates search with viewerId to SearchService', async () => {
    const expected = {
      query: 'mycast',
      type: SearchResultType.ALL,
      sort: SearchSortBy.RELEVANCE,
      page: 1,
      size: 20,
      total: 0,
      hasMore: false,
      counts: { all: 0, videos: 0, playlists: 0, channels: 0 },
      items: [],
    };
    const mockService = {
      getSuggestions: vi.fn(),
      search: vi.fn().mockResolvedValue(expected),
    } as unknown as SearchService;

    const controller = new SearchController(mockService);
    const res = await controller.search(
      { q: 'mycast', type: SearchResultType.ALL },
      'viewer-1',
    );

    expect(mockService.search).toHaveBeenCalledWith(
      { q: 'mycast', type: SearchResultType.ALL },
      'viewer-1',
    );
    expect(res).toEqual(expected);
  });
});

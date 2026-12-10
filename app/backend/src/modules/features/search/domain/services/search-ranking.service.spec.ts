import { describe, expect, it } from 'vitest';
import { SearchChannelCandidateRes } from '../../../channel/contracts/channel-search.contract';
import {
  SearchPlaylistCandidateRes,
  SearchVideoCandidateRes,
} from '../../../video/contracts/video-search.contract';
import { SearchSortBy } from '../enums/search-sort-by.enum';
import { SearchQueryTerm } from '../value-objects/search-query-term.vo';
import {
  RankedChannelItem,
  RankedPlaylistItem,
  RankedVideoItem,
  SearchRankingService,
} from './search-ranking.service';

describe('SearchQueryTerm & SearchRankingService', () => {
  const service = new SearchRankingService();

  describe('SearchQueryTerm', () => {
    it('normalizes whitespace, handle prefix, deduplicates tokens (max 8), and generates safe cacheKey', () => {
      const term = SearchQueryTerm.from('  @MyCast   Studio  mycast  tour  ');
      expect(term.raw).toBe('@MyCast Studio mycast tour');
      expect(term.normalized).toBe('@mycast studio mycast tour');
      expect(term.handleNormalized).toBe('mycast studio mycast tour');
      expect(term.tokens).toEqual(['@mycast', 'studio', 'mycast', 'tour']);
      expect(term.cacheKey).toMatch(/^[a-f0-9]{24}$/);
    });

    it('caps tokens at 8 unique tokens', () => {
      const term = SearchQueryTerm.from('t1 t2 t3 t4 t5 t6 t7 t8 t9 t10');
      expect(term.tokens).toHaveLength(8);
    });
  });

  describe('scoreTextRelevance & entity scoring', () => {
    it('orders exact > prefix > token coverage > substring > secondary', () => {
      const term = SearchQueryTerm.from('mycast studio');
      const exact = service.scoreTextRelevance('MyCast Studio', '', term);
      const prefix = service.scoreTextRelevance('MyCast Studio Tour', '', term);
      const tokens = service.scoreTextRelevance(
        'Studio tour with MyCast',
        '',
        term,
      );
      const secondary = service.scoreTextRelevance(
        'Unrelated Title',
        'Recorded at MyCast Studio',
        term,
      );

      expect(exact).toBeGreaterThan(prefix);
      expect(prefix).toBeGreaterThan(tokens);
      expect(tokens).toBeGreaterThan(secondary);
      expect(secondary).toBe(10);
    });

    it('boosts exact @handle match on channels', () => {
      const term = SearchQueryTerm.from('@mycasttech');
      const channel: SearchChannelCandidateRes = {
        channelId: 'ch-1',
        ownerId: 'u-1',
        name: 'Tech Studio',
        handle: '@mycasttech',
        bio: '',
        avatarUrl: '',
        followersCount: 1000,
        totalVideos: 10,
        totalViews: 5000,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };
      const score = service.scoreChannel(channel, term);
      expect(score).toBeGreaterThan(115);
    });

    it('applies recency bonus to videos and empty-playlist penalty', () => {
      const now = new Date('2026-12-08T00:00:00Z');
      const term = SearchQueryTerm.from('mycast');

      const recentVideo: SearchVideoCandidateRes = {
        videoId: 'v-1',
        authorId: 'u-1',
        title: 'MyCast',
        description: '',
        thumbnailUrl: '',
        views: 100,
        likesCount: 10,
        sharesCount: 1,
        durationSeconds: 120,
        createdAt: new Date('2026-12-06T00:00:00Z'),
      };
      const oldVideo: SearchVideoCandidateRes = {
        ...recentVideo,
        videoId: 'v-2',
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };

      expect(service.scoreVideo(recentVideo, term, now)).toBeGreaterThan(
        service.scoreVideo(oldVideo, term, now),
      );

      const nonEmptyPlaylist: SearchPlaylistCandidateRes = {
        playlistId: 'pl-1',
        authorId: 'u-1',
        title: 'MyCast',
        description: '',
        videoCount: 5,
        thumbnailUrl: '',
        createdAt: now,
        updatedAt: now,
      };
      const emptyPlaylist: SearchPlaylistCandidateRes = {
        ...nonEmptyPlaylist,
        playlistId: 'pl-2',
        videoCount: 0,
      };

      expect(service.scorePlaylist(nonEmptyPlaylist, term)).toBeGreaterThan(
        service.scorePlaylist(emptyPlaylist, term),
      );
    });
  });

  describe('composeAllTabResults', () => {
    const makeChannel = (id: string, score: number): RankedChannelItem => ({
      itemType: 'CHANNEL',
      score,
      popularity: 100,
      createdAtMs: 1000,
      channel: {
        channelId: id,
        ownerId: `owner-${id}`,
        name: `Channel ${id}`,
        handle: `@ch${id}`,
        bio: '',
        avatarUrl: '',
        followersCount: 100,
        totalVideos: 5,
        totalViews: 100,
        createdAt: new Date(1000),
        isFollowedByViewer: false,
      },
    });

    const makeVideo = (
      id: string,
      score: number,
      views: number,
      createdAtMs: number,
    ): RankedVideoItem => ({
      itemType: 'VIDEO',
      score,
      popularity: views,
      createdAtMs,
      video: {
        videoId: id,
        authorId: 'owner-1',
        title: `Video ${id}`,
        description: '',
        thumbnailUrl: '',
        views,
        likesCount: 0,
        sharesCount: 0,
        durationSeconds: 60,
        createdAt: new Date(createdAtMs),
        channel: null,
      },
    });

    const makePlaylist = (id: string, score: number): RankedPlaylistItem => ({
      itemType: 'PLAYLIST',
      score,
      popularity: 5,
      createdAtMs: 2000,
      playlist: {
        playlistId: id,
        authorId: 'owner-1',
        title: `Playlist ${id}`,
        description: '',
        videoCount: 5,
        thumbnailUrl: '',
        createdAt: new Date(2000),
        updatedAt: new Date(2000),
        channel: null,
      },
    });

    it('puts at most 3 top channels first on RELEVANCE sort', () => {
      const channels = [
        makeChannel('1', 50),
        makeChannel('2', 90),
        makeChannel('3', 70),
        makeChannel('4', 30),
      ];
      const videos = [makeVideo('v1', 110, 500, 3000)];
      const playlists = [makePlaylist('p1', 80)];

      const composed = service.composeAllTabResults(
        channels,
        videos,
        playlists,
        SearchSortBy.RELEVANCE,
      );

      expect(composed.slice(0, 3).map((i) => i.channel?.channelId)).toEqual([
        '2',
        '3',
        '1',
      ]);
      expect(composed[3].video?.videoId).toBe('v1');
      expect(composed[4].playlist?.playlistId).toBe('p1');
      expect(composed[5].channel?.channelId).toBe('4');
    });

    it('sorts uniformly by VIEWS when sortBy is VIEWS', () => {
      const channels = [makeChannel('1', 90)];
      const videos = [makeVideo('v1', 10, 5000, 3000)];
      const composed = service.composeAllTabResults(
        channels,
        videos,
        [],
        SearchSortBy.VIEWS,
      );
      expect(composed[0].video?.videoId).toBe('v1');
    });
  });

  describe('buildSuggestions', () => {
    it('caps at 2 channels, 4 videos, 2 playlists and deduplicates', () => {
      const term = SearchQueryTerm.from('mycast');
      const now = new Date();
      const channels: SearchChannelCandidateRes[] = [1, 2, 3].map((i) => ({
        channelId: `c-${i}`,
        ownerId: `o-${i}`,
        name: `MyCast Channel ${i}`,
        handle: `@mycast${i}`,
        bio: '',
        avatarUrl: '',
        followersCount: 100 * i,
        totalVideos: 10,
        totalViews: 1000,
        createdAt: now,
      }));
      const videos: SearchVideoCandidateRes[] = [1, 2, 3, 4, 5].map((i) => ({
        videoId: `v-${i}`,
        authorId: `o-1`,
        title: `MyCast Video ${i}`,
        description: '',
        thumbnailUrl: '',
        views: 100 * i,
        likesCount: 10,
        sharesCount: 1,
        durationSeconds: 60,
        createdAt: now,
      }));
      const playlists: SearchPlaylistCandidateRes[] = [1, 2, 3].map((i) => ({
        playlistId: `p-${i}`,
        authorId: `o-1`,
        title: `MyCast Playlist ${i}`,
        description: '',
        videoCount: 3,
        thumbnailUrl: '',
        createdAt: now,
        updatedAt: now,
      }));

      const suggestions = service.buildSuggestions(
        channels,
        videos,
        playlists,
        term,
        8,
      );
      expect(suggestions).toHaveLength(8);
      expect(suggestions.filter((s) => s.type === 'CHANNEL')).toHaveLength(2);
      expect(suggestions.filter((s) => s.type === 'VIDEO')).toHaveLength(4);
      expect(suggestions.filter((s) => s.type === 'PLAYLIST')).toHaveLength(2);
    });
  });
});

import { Injectable } from '@nestjs/common';
import {
  SearchPlaylistCandidateRes,
  SearchVideoCandidateRes,
} from '../../../video/contracts/video-search.contract';
import { SearchChannelCandidateRes } from '../../../channel/contracts/channel-search.contract';
import {
  SearchChannelItemRes,
  SearchPlaylistItemRes,
  SearchResultItemRes,
  SearchSuggestionItemRes,
  SearchVideoItemRes,
} from '../../dtos/res.dto';
import { SearchSortBy } from '../enums/search-sort-by.enum';
import { SearchQueryTerm } from '../value-objects/search-query-term.vo';

export interface RankedChannelItem {
  itemType: 'CHANNEL';
  score: number;
  popularity: number;
  createdAtMs: number;
  channel: SearchChannelItemRes;
}

export interface RankedVideoItem {
  itemType: 'VIDEO';
  score: number;
  popularity: number;
  createdAtMs: number;
  video: SearchVideoItemRes;
}

export interface RankedPlaylistItem {
  itemType: 'PLAYLIST';
  score: number;
  popularity: number;
  createdAtMs: number;
  playlist: SearchPlaylistItemRes;
}

export type RankedSearchItem =
  RankedChannelItem | RankedVideoItem | RankedPlaylistItem;

const MS_PER_DAY = 86_400_000;

@Injectable()
export class SearchRankingService {
  scoreTextRelevance(
    primaryText: string,
    secondaryText: string,
    term: SearchQueryTerm,
  ): number {
    if (!term.normalized) {
      return 0;
    }

    const primary = (primaryText ?? '').trim().toLowerCase();
    const secondary = (secondaryText ?? '').trim().toLowerCase();

    let score = 0;
    if (primary === term.normalized) {
      score += 100;
    } else if (primary.startsWith(term.normalized)) {
      score += 60;
    } else if (
      term.tokens.length > 0 &&
      term.tokens.every((token) => primary.includes(token))
    ) {
      score += 40;
    } else if (primary.includes(term.normalized)) {
      score += 25;
    }

    if (
      secondary &&
      (secondary.includes(term.normalized) ||
        (term.tokens.length > 0 &&
          term.tokens.every((token) => secondary.includes(token))))
    ) {
      score += 10;
    }

    return score;
  }

  scoreChannel(
    channel: SearchChannelCandidateRes,
    term: SearchQueryTerm,
  ): number {
    let score = this.scoreTextRelevance(channel.name, channel.bio ?? '', term);

    const handleLower = (channel.handle ?? '').trim().toLowerCase();
    const handleBare = handleLower.replace(/^@+/, '');

    if (term.handleNormalized) {
      if (
        handleBare === term.handleNormalized ||
        handleLower === term.normalized
      ) {
        score += 115; // exact handle match (+100 relevance equivalent + 15 handle priority)
      } else if (
        handleBare.startsWith(term.handleNormalized) ||
        handleLower.startsWith(term.normalized)
      ) {
        score += 75; // prefix handle match (+60 + 15)
      } else if (handleBare.includes(term.handleNormalized)) {
        score += 25;
      }
    }

    const followers = Math.max(0, Number(channel.followersCount ?? 0));
    score += Math.min(25, Math.log10(followers + 1) * 5);

    return Number(score.toFixed(4));
  }

  scoreVideo(
    video: SearchVideoCandidateRes,
    term: SearchQueryTerm,
    now: Date = new Date(),
  ): number {
    let score = this.scoreTextRelevance(
      video.title,
      video.description ?? '',
      term,
    );

    const views = Math.max(0, Number(video.views ?? 0));
    score += Math.min(20, Math.log10(views + 1) * 4);

    const ageDays =
      (now.getTime() - new Date(video.createdAt).getTime()) / MS_PER_DAY;
    if (ageDays <= 7) {
      score += 8;
    } else if (ageDays <= 30) {
      score += 4;
    }

    return Number(score.toFixed(4));
  }

  scorePlaylist(
    playlist: SearchPlaylistCandidateRes,
    term: SearchQueryTerm,
  ): number {
    let score = this.scoreTextRelevance(
      playlist.title,
      playlist.description ?? '',
      term,
    );

    const videoCount = Math.max(0, Number(playlist.videoCount ?? 0));
    if (videoCount === 0) {
      score -= 10;
    } else {
      score += Math.min(15, Math.log10(videoCount + 1) * 6);
    }

    return Number(score.toFixed(4));
  }

  sortItems<T extends RankedSearchItem>(items: T[], sortBy: SearchSortBy): T[] {
    return [...items].sort((a, b) => {
      if (sortBy === SearchSortBy.VIEWS) {
        if (b.popularity !== a.popularity) {
          return b.popularity - a.popularity;
        }
        if (b.score !== a.score) {
          return b.score - a.score;
        }
        return b.createdAtMs - a.createdAtMs;
      }

      if (sortBy === SearchSortBy.NEWEST) {
        if (b.createdAtMs !== a.createdAtMs) {
          return b.createdAtMs - a.createdAtMs;
        }
        if (b.score !== a.score) {
          return b.score - a.score;
        }
        return b.popularity - a.popularity;
      }

      // RELEVANCE
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (b.popularity !== a.popularity) {
        return b.popularity - a.popularity;
      }
      return b.createdAtMs - a.createdAtMs;
    });
  }

  composeAllTabResults(
    channels: RankedChannelItem[],
    videos: RankedVideoItem[],
    playlists: RankedPlaylistItem[],
    sortBy: SearchSortBy,
  ): SearchResultItemRes[] {
    let ordered: RankedSearchItem[];

    if (sortBy === SearchSortBy.RELEVANCE) {
      const sortedChannels = this.sortItems(channels, SearchSortBy.RELEVANCE);
      const topChannels = sortedChannels.slice(0, 3);
      const remainingChannels = sortedChannels.slice(3);
      const remainingMixed = this.sortItems<RankedSearchItem>(
        [...remainingChannels, ...videos, ...playlists],
        SearchSortBy.RELEVANCE,
      );
      ordered = [...topChannels, ...remainingMixed];
    } else {
      ordered = this.sortItems<RankedSearchItem>(
        [...channels, ...videos, ...playlists],
        sortBy,
      );
    }

    return ordered.map((item) => SearchResultItemRes.of(item));
  }

  buildSuggestions(
    channels: SearchChannelCandidateRes[],
    videos: SearchVideoCandidateRes[],
    playlists: SearchPlaylistCandidateRes[],
    term: SearchQueryTerm,
    limit: number,
  ): SearchSuggestionItemRes[] {
    const rankedChannels = [...channels]
      .map((c) => ({ c, score: this.scoreChannel(c, term) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    const rankedVideos = [...videos]
      .map((v) => ({ v, score: this.scoreVideo(v, term) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const rankedPlaylists = [...playlists]
      .map((p) => ({ p, score: this.scorePlaylist(p, term) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);

    const suggestions: SearchSuggestionItemRes[] = [];
    const seen = new Set<string>();

    const pushUnique = (item: SearchSuggestionItemRes) => {
      const key = `${item.type}:${item.text.trim().toLowerCase()}`;
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      suggestions.push(item);
    };

    for (const { c } of rankedChannels) {
      const handleLabel = c.handle.startsWith('@') ? c.handle : `@${c.handle}`;
      pushUnique(
        SearchSuggestionItemRes.of({
          type: 'CHANNEL',
          entityId: c.channelId,
          text: c.name,
          subtitle: `Kênh • ${handleLabel}`,
          thumbnailUrl: c.avatarUrl ?? '',
          targetHref: `/channel/${encodeURIComponent(c.handle || c.ownerId)}`,
        }),
      );
    }

    for (const { v } of rankedVideos) {
      pushUnique(
        SearchSuggestionItemRes.of({
          type: 'VIDEO',
          entityId: v.videoId,
          text: v.title,
          subtitle: 'Video',
          thumbnailUrl: v.thumbnailUrl ?? '',
          targetHref: `/watch/${encodeURIComponent(v.videoId)}`,
        }),
      );
    }

    for (const { p } of rankedPlaylists) {
      pushUnique(
        SearchSuggestionItemRes.of({
          type: 'PLAYLIST',
          entityId: p.playlistId,
          text: p.title,
          subtitle: `Danh sách phát • ${p.videoCount} video`,
          thumbnailUrl: p.thumbnailUrl ?? '',
          targetHref: `/playlists/${encodeURIComponent(p.playlistId)}`,
        }),
      );
    }

    return suggestions.slice(0, Math.max(0, limit));
  }
}

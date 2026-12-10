import type { Playlist } from '../domain/entities/playlist.entity';
import type { Video } from '../domain/entities/video.entity';

export const VIDEO_SEARCH_CONTRACT = Symbol('VIDEO_SEARCH_CONTRACT');

export class SearchVideoCandidateRes {
  videoId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  thumbnailUrl!: string;
  views!: number;
  likesCount!: number;
  sharesCount!: number;
  durationSeconds!: number | null;
  createdAt!: Date;

  static of(video: Video, thumbnailUrl: string): SearchVideoCandidateRes {
    const res = new SearchVideoCandidateRes();
    res.videoId = video.videoId;
    res.authorId = video.authorId;
    res.title = video.title;
    res.description = video.description ?? '';
    res.thumbnailUrl = thumbnailUrl;
    res.views = Number(video.views ?? 0);
    res.likesCount = Number(video.likesCount ?? 0);
    res.sharesCount = Number(video.sharesCount ?? 0);
    res.durationSeconds = video.processingMetadata?.duration ?? null;
    res.createdAt = video.createdAt;
    return res;
  }
}

export class SearchPlaylistCandidateRes {
  playlistId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  videoCount!: number;
  thumbnailUrl!: string;
  createdAt!: Date;
  updatedAt!: Date;

  static of(
    playlist: Playlist,
    thumbnailUrl: string,
  ): SearchPlaylistCandidateRes {
    const res = new SearchPlaylistCandidateRes();
    res.playlistId = playlist.playlistId;
    res.authorId = playlist.authorId;
    res.title = playlist.title;
    res.description = playlist.description ?? '';
    res.videoCount = (playlist.videoIds ?? []).length;
    res.thumbnailUrl = thumbnailUrl;
    res.createdAt = playlist.createdAt;
    res.updatedAt = playlist.updatedAt;
    return res;
  }
}

export class VideoSearchReq {
  query!: string;
  tokens!: string[];
  limit!: number;
}

export interface VideoSearchContract {
  searchPublicVideos(
    params: VideoSearchReq,
  ): Promise<SearchVideoCandidateRes[]>;
  searchPublicPlaylists(
    params: VideoSearchReq,
  ): Promise<SearchPlaylistCandidateRes[]>;
}

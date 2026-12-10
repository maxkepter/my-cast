export const VIDEO_SEARCH_CONTRACT = Symbol('VIDEO_SEARCH_CONTRACT');

export interface SearchVideoCandidate {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: Date;
}

export interface SearchPlaylistCandidate {
  playlistId: string;
  authorId: string;
  title: string;
  description: string;
  videoCount: number;
  thumbnailUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoSearchParams {
  query: string;
  tokens: string[];
  limit: number;
}

export interface VideoSearchContract {
  searchPublicVideos(
    params: VideoSearchParams,
  ): Promise<SearchVideoCandidate[]>;
  searchPublicPlaylists(
    params: VideoSearchParams,
  ): Promise<SearchPlaylistCandidate[]>;
}

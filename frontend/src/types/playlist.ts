export type PlaylistVisibility = "PUBLIC" | "PRIVATE" | "UNLISTED";

export interface PlaylistVideoItem {
  videoId: string;
  authorId: string;
  title: string;
  description?: string;
  thumbnail?: string;
  videoFile?: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  duration?: number | null;
  durationSeconds?: number;
}

export interface PlaylistRes {
  playlistId: string;
  playlistName: string;
  playlistDescription?: string;
  visibility?: PlaylistVisibility;
  authorId?: string;
  videoCount?: number;
  videos: PlaylistVideoItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreatePlaylistReq {
  playlistName: string;
  playlistDescription?: string;
  visibility?: PlaylistVisibility;
}

export interface UpdatePlaylistReq {
  playlistName?: string;
  playlistDescription?: string;
  visibility?: PlaylistVisibility;
  videoIds?: string[];
}

export interface AddVideoToPlaylistReq {
  videoId: string;
  playlistId: string;
}

export interface PlaylistQueryReq {
  page?: number;
  size?: number;
}

export interface PaginatedPlaylistRes {
  data: PlaylistRes[];
  total: number;
  req?: {
    page: number;
    size: number;
  };
}

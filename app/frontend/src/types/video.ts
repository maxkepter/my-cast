export type VideoVisibility = "PUBLIC" | "PRIVATE" | "UNLISTED" | "SCHEDULED";
export type VideoReactionType = "LIKE" | "DISLIKE";
export type SharePlatform = "DIRECT_LINK" | "FACEBOOK" | "TWITTER" | "EMBED";

export interface VideoConfig {
  visibility: VideoVisibility;
  allowComments: boolean;
  scheduledAt?: string | null;
}

export interface VideoRes {
  videoId: string;
  authorId: string;
  title: string;
  description?: string;
  thumbnail?: string;
  videoFile?: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  config?: VideoConfig;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateVideoReq {
  title?: string;
  description?: string;
  visibility?: VideoVisibility;
  allowComments?: boolean;
  scheduleAt?: string | null;
}

export interface ToggleVideoLikeReq {
  videoId: string;
}

export interface VideoLikeRes {
  videoId: string;
  isLiked: boolean;
  totalLikes: number;
}

export interface ShareVideoReq {
  videoId: string;
  platform?: SharePlatform;
}

export interface ShareVideoRes {
  videoId: string;
  shareUrl: string;
  embedCode: string;
  totalShares: number;
}

export interface StoryboardCue {
  startSeconds: number;
  endSeconds: number;
  imageUrl: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WatchVideoChannelRes {
  channelId: string;
  ownerId: string;
  name: string;
  handle: string;
  avatarUrl: string;
  followersCount: number;
  isFollowedByViewer: boolean;
}

export interface WatchVideoRes extends VideoRes {
  videoFile: string;
  storyboardVttUrl?: string;
  previewUrl?: string;
  renditions?: string[];
  duration?: number | null;
  width?: number | null;
  height?: number | null;
  visibility?: VideoVisibility;
  allowComments?: boolean;
  scheduledAt?: string | null;
  channel?: WatchVideoChannelRes;
}

export interface LikedVideoItemRes extends VideoRes {
  duration?: number | null;
  likedAt?: string;
  channel?: WatchVideoChannelRes;
}

export interface PaginatedLikedVideosRes {
  data: LikedVideoItemRes[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
}

export interface AuthorVideoItem {
  videoId: string;
  authorId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  views: number;
  likesCount: number;
  sharesCount: number;
  durationSeconds: number | null;
  createdAt: string;
}

export interface PaginatedAuthorVideosRes {
  data: AuthorVideoItem[];
  total: number;
  req: {
    page: number;
    size: number;
  };
}

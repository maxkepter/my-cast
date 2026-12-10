import { VideoVisibility } from '../domain/enums/video-visibility.enum';
import { VideoStatus } from '../domain/enums/video-status.enum';
import { PlaylistVisibility } from '../domain/enums/playlist-visibility.enum';

export class VideoConfigRes {
  visibility!: VideoVisibility;
  allowComments!: boolean;
  scheduledAt?: Date;

  static of(
    visibility: VideoVisibility,
    allowComments: boolean,
    scheduledAt?: Date,
  ): VideoConfigRes {
    const res = new VideoConfigRes();
    res.visibility = visibility;
    res.allowComments = allowComments;
    res.scheduledAt = scheduledAt;
    return res;
  }
}

export class VideoRes {
  videoId!: string;
  authorId!: string;
  description!: string;
  title!: string;
  thumbnail!: string;
  videoFile!: string;
  views!: number;
  likesCount?: number;
  sharesCount?: number;
  config!: VideoConfigRes;
  status?: VideoStatus;
  failureReason?: string | null;

  static of(
    videoId: string,
    authorId: string,
    description: string,
    title: string,
    thumbnail: string,
    videoFile: string,
    views: number,
    config: VideoConfigRes,
    likesCount = 0,
    sharesCount = 0,
    status?: VideoStatus,
    failureReason?: string | null,
  ): VideoRes {
    const res = new VideoRes();
    res.videoId = videoId;
    res.authorId = authorId;
    res.description = description;
    res.title = title;
    res.thumbnail = thumbnail;
    res.videoFile = videoFile;
    res.views = views;
    res.likesCount = likesCount;
    res.sharesCount = sharesCount;
    res.config = config;
    if (status !== undefined) {
      res.status = status;
    }
    if (failureReason !== undefined) {
      res.failureReason = failureReason;
    }
    return res;
  }
}

export class InitiateVideoUploadRes {
  videoId!: string;
  storageKey!: string;
  videoKey!: string;
  uploadUrl!: string;
  thumbnailKey?: string;
  thumbnailUploadUrl?: string;
  status!: VideoStatus;
  expiresInSeconds?: number;

  static of(props: {
    videoId: string;
    storageKey: string;
    videoKey: string;
    uploadUrl: string;
    status: VideoStatus;
    thumbnailKey?: string;
    thumbnailUploadUrl?: string;
    expiresInSeconds?: number;
  }): InitiateVideoUploadRes {
    const res = new InitiateVideoUploadRes();
    res.videoId = props.videoId;
    res.storageKey = props.storageKey;
    res.videoKey = props.videoKey;
    res.uploadUrl = props.uploadUrl;
    res.status = props.status;
    res.thumbnailKey = props.thumbnailKey;
    res.thumbnailUploadUrl = props.thumbnailUploadUrl;
    res.expiresInSeconds = props.expiresInSeconds;
    return res;
  }
}

export class CompleteVideoUploadRes {
  videoId!: string;
  status!: VideoStatus;
  storageKey!: string;
  etag?: string;
  message?: string;

  static of(props: {
    videoId: string;
    status: VideoStatus;
    storageKey: string;
    etag?: string;
    message?: string;
  }): CompleteVideoUploadRes {
    const res = new CompleteVideoUploadRes();
    res.videoId = props.videoId;
    res.status = props.status;
    res.storageKey = props.storageKey;
    res.etag = props.etag;
    res.message = props.message;
    return res;
  }
}

export type VideoStatusSseEventType =
  'status' | 'processing' | 'completed' | 'failed';

export class VideoStatusEventDto {
  videoId!: string;
  status!: VideoStatus;
  event?: VideoStatusSseEventType;
  message?: string;
  reason?: string | null;
  errorCode?: string | null;
  updatedAt?: string;

  static of(params: {
    videoId: string;
    status: VideoStatus;
    event?: VideoStatusSseEventType;
    message?: string;
    reason?: string | null;
    errorCode?: string | null;
    updatedAt?: string;
  }): VideoStatusEventDto {
    const res = new VideoStatusEventDto();
    res.videoId = params.videoId;
    res.status = params.status;
    if (params.event !== undefined) {
      res.event = params.event;
    }
    if (params.message !== undefined) {
      res.message = params.message;
    }
    if (params.reason !== undefined) {
      res.reason = params.reason;
    }
    if (params.errorCode !== undefined) {
      res.errorCode = params.errorCode;
    }
    if (params.updatedAt !== undefined) {
      res.updatedAt = params.updatedAt;
    }
    return res;
  }
}

export class WatchVideoChannelRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;
  followersCount!: number;
  isFollowedByViewer!: boolean;

  static of(channel: {
    channelId: string;
    ownerId: string;
    name: string;
    handle: string;
    avatarUrl: string;
    followersCount: number;
    isFollowedByViewer: boolean;
  }): WatchVideoChannelRes {
    const res = new WatchVideoChannelRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.avatarUrl = channel.avatarUrl;
    res.followersCount = channel.followersCount;
    res.isFollowedByViewer = channel.isFollowedByViewer;
    return res;
  }
}

export type WatchVideoResExtras = {
  storyboardVttUrl?: string | null;
  previewUrl?: string | null;
  renditions?: string[];
  duration?: number | null;
  width?: number | null;
  height?: number | null;
  visibility?: VideoVisibility;
  allowComments?: boolean;
  scheduledAt?: Date | null;
  createdAt?: Date;
  channel?: WatchVideoChannelRes;
};

export class WatchVideoRes {
  videoId!: string;
  authorId!: string;
  description!: string;
  title!: string;
  thumbnail!: string;
  videoFile!: string;
  views!: number;
  likesCount?: number;
  sharesCount?: number;
  storyboardVttUrl?: string | null;
  previewUrl?: string | null;
  renditions?: string[];
  duration?: number | null;
  width?: number | null;
  height?: number | null;
  visibility?: VideoVisibility;
  allowComments?: boolean;
  scheduledAt?: Date | null;
  createdAt?: Date;
  channel?: WatchVideoChannelRes;

  static of(
    videoId: string,
    authorId: string,
    description: string,
    title: string,
    thumbnail: string,
    videoFile: string,
    views: number,
    likesCount = 0,
    sharesCount = 0,
    extras?: WatchVideoResExtras,
  ): WatchVideoRes {
    const res = new WatchVideoRes();
    res.videoId = videoId;
    res.authorId = authorId;
    res.description = description;
    res.title = title;
    res.thumbnail = thumbnail;
    res.videoFile = videoFile;
    res.views = views;
    res.likesCount = likesCount;
    res.sharesCount = sharesCount;
    if (extras) {
      if (extras.storyboardVttUrl !== undefined) {
        res.storyboardVttUrl = extras.storyboardVttUrl;
      }
      if (extras.previewUrl !== undefined) {
        res.previewUrl = extras.previewUrl;
      }
      if (extras.renditions !== undefined) {
        res.renditions = extras.renditions;
      }
      if (extras.duration !== undefined) {
        res.duration = extras.duration;
      }
      if (extras.width !== undefined) {
        res.width = extras.width;
      }
      if (extras.height !== undefined) {
        res.height = extras.height;
      }
      if (extras.visibility !== undefined) {
        res.visibility = extras.visibility;
      }
      if (extras.allowComments !== undefined) {
        res.allowComments = extras.allowComments;
      }
      if (extras.scheduledAt !== undefined) {
        res.scheduledAt = extras.scheduledAt;
      }
      if (extras.createdAt !== undefined) {
        res.createdAt = extras.createdAt;
      }
      if (extras.channel !== undefined) {
        res.channel = extras.channel;
      }
    }
    return res;
  }
}

export type PlaylistResMeta = {
  authorId?: string;
  visibility?: PlaylistVisibility;
  videoCount?: number;
  createdAt?: Date;
  updatedAt?: Date;
};

export class PlaylistRes {
  playlistId!: string;
  authorId?: string;
  playlistName!: string;
  playlistDescription!: string;
  visibility?: PlaylistVisibility;
  videoCount?: number;
  videos?: WatchVideoRes[];
  createdAt?: Date;
  updatedAt?: Date;

  static of(
    playlistId: string,
    playlistName: string,
    playlistDescription: string,
    videos?: WatchVideoRes[],
    meta?: PlaylistResMeta,
  ): PlaylistRes {
    const res = new PlaylistRes();
    res.playlistId = playlistId;
    res.playlistName = playlistName;
    res.playlistDescription = playlistDescription;
    res.videos = videos;
    if (meta) {
      if (meta.authorId !== undefined) {
        res.authorId = meta.authorId;
      }
      if (meta.visibility !== undefined) {
        res.visibility = meta.visibility;
      }
      if (meta.videoCount !== undefined) {
        res.videoCount = meta.videoCount;
      }
      if (meta.createdAt !== undefined) {
        res.createdAt = meta.createdAt;
      }
      if (meta.updatedAt !== undefined) {
        res.updatedAt = meta.updatedAt;
      }
    }
    return res;
  }
}

export class ShareVideoResDto {
  videoId!: string;
  shareUrl!: string;
  embedCode?: string;
  totalShares!: number;

  static of(
    videoId: string,
    shareUrl: string,
    totalShares: number,
    embedCode?: string,
  ): ShareVideoResDto {
    const res = new ShareVideoResDto();
    res.videoId = videoId;
    res.shareUrl = shareUrl;
    res.totalShares = totalShares;
    res.embedCode = embedCode;
    return res;
  }
}

export class VideoLikeResDto {
  videoId!: string;
  isLiked!: boolean;
  totalLikes!: number;

  static of(
    videoId: string,
    isLiked: boolean,
    totalLikes: number,
  ): VideoLikeResDto {
    const res = new VideoLikeResDto();
    res.videoId = videoId;
    res.isLiked = isLiked;
    res.totalLikes = totalLikes;
    return res;
  }
}

export class LikedVideoChannelRes {
  channelId!: string;
  ownerId!: string;
  name!: string;
  handle!: string;
  avatarUrl!: string;

  static of(channel: {
    channelId: string;
    ownerId: string;
    name: string;
    handle: string;
    avatarUrl: string;
  }): LikedVideoChannelRes {
    const res = new LikedVideoChannelRes();
    res.channelId = channel.channelId;
    res.ownerId = channel.ownerId;
    res.name = channel.name;
    res.handle = channel.handle;
    res.avatarUrl = channel.avatarUrl;
    return res;
  }
}

export class LikedVideoItemRes {
  videoId!: string;
  authorId!: string;
  title!: string;
  description!: string;
  thumbnail!: string;
  views!: number;
  likesCount!: number;
  sharesCount!: number;
  duration?: number | null;
  createdAt?: Date;
  likedAt!: Date;
  channel?: LikedVideoChannelRes;

  static of(params: {
    videoId: string;
    authorId: string;
    title: string;
    description: string;
    thumbnail: string;
    views: number;
    likesCount: number;
    sharesCount: number;
    duration?: number | null;
    createdAt?: Date;
    likedAt: Date;
    channel?: LikedVideoChannelRes;
  }): LikedVideoItemRes {
    const res = new LikedVideoItemRes();
    res.videoId = params.videoId;
    res.authorId = params.authorId;
    res.title = params.title;
    res.description = params.description;
    res.thumbnail = params.thumbnail;
    res.views = params.views;
    res.likesCount = params.likesCount;
    res.sharesCount = params.sharesCount;
    if (params.duration !== undefined) {
      res.duration = params.duration;
    }
    if (params.createdAt !== undefined) {
      res.createdAt = params.createdAt;
    }
    res.likedAt = params.likedAt;
    if (params.channel !== undefined) {
      res.channel = params.channel;
    }
    return res;
  }
}

export class PaginatedLikedVideosRes {
  data!: LikedVideoItemRes[];
  total!: number;
  page!: number;
  size!: number;
  hasMore!: boolean;

  static of(
    data: LikedVideoItemRes[],
    total: number,
    page: number,
    size: number,
  ): PaginatedLikedVideosRes {
    const res = new PaginatedLikedVideosRes();
    res.data = data;
    res.total = total;
    res.page = page;
    res.size = size;
    res.hasMore = page * size < total;
    return res;
  }
}

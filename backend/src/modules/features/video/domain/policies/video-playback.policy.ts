import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Video } from '../entities/video.entity';
import { VideoStatus } from '../enums/video-status.enum';
import { VideoVisibility } from '../enums/video-visibility.enum';

@Injectable()
export class VideoPlaybackPolicy {
  assertCanWatch(
    video: Video | null | undefined,
    viewerId?: string | null,
    now: Date = new Date(),
  ): Video {
    if (!video) {
      throw new NotFoundException('Video not found or has been deleted');
    }

    const isOwner = Boolean(viewerId && video.authorId === viewerId);
    const visibility = video.config?.visibility ?? VideoVisibility.PUBLIC;

    if (visibility === VideoVisibility.PRIVATE && !isOwner) {
      throw new ForbiddenException('This video is private');
    }

    if (visibility === VideoVisibility.SCHEDULED && !isOwner) {
      const scheduledAt = video.config?.scheduledAt
        ? new Date(video.config.scheduledAt)
        : null;
      if (!scheduledAt || now.getTime() < scheduledAt.getTime()) {
        throw new ForbiddenException('This video has not been published yet');
      }
    }

    if (video.videoStatus !== VideoStatus.PROCESSED) {
      if (video.videoStatus === VideoStatus.FAILED) {
        throw new ConflictException(
          'Video processing failed and cannot be played',
        );
      }
      throw new ConflictException(
        'Video is still being processed and is not ready for playback',
      );
    }

    return video;
  }

  canIncludeInPlaylistView(
    video: Video | null | undefined,
    viewerId?: string | null,
    now: Date = new Date(),
  ): boolean {
    if (!video) {
      return false;
    }

    const isOwner = Boolean(viewerId && video.authorId === viewerId);
    const visibility = video.config?.visibility ?? VideoVisibility.PUBLIC;

    if (visibility === VideoVisibility.PRIVATE && !isOwner) {
      return false;
    }

    if (visibility === VideoVisibility.SCHEDULED && !isOwner) {
      const scheduledAt = video.config?.scheduledAt
        ? new Date(video.config.scheduledAt)
        : null;
      if (!scheduledAt || now.getTime() < scheduledAt.getTime()) {
        return false;
      }
    }

    if (video.videoStatus !== VideoStatus.PROCESSED && !isOwner) {
      return false;
    }

    return true;
  }

  canRecommendPublicly(
    video: Video | null | undefined,
    now: Date = new Date(),
  ): boolean {
    if (!video) {
      return false;
    }

    if (video.videoStatus !== VideoStatus.PROCESSED) {
      return false;
    }

    const visibility = video.config?.visibility ?? VideoVisibility.PUBLIC;
    if (visibility === VideoVisibility.PUBLIC) {
      return true;
    }

    if (visibility === VideoVisibility.SCHEDULED) {
      const scheduledAt = video.config?.scheduledAt
        ? new Date(video.config.scheduledAt)
        : null;
      return Boolean(scheduledAt && now.getTime() >= scheduledAt.getTime());
    }

    return false;
  }
}

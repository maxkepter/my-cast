import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { UserUpdatedEvent } from '../../../user/domain/events/user-updated.event';
import { VideoDeletedEvent } from '../../../video/domain/events/video-deleted.event';
import { VideoProcessCompletedEvent } from '../../../video/domain/events/video-process-completed.event';
import { ChannelService } from '../services/channel.service';

@Injectable()
export class ChannelEventsHandler {
  private readonly logger = new Logger(ChannelEventsHandler.name);

  constructor(private readonly channelService: ChannelService) {}

  @OnEvent(UserCreatedEvent.EVENT_NAME)
  async handleUserCreated(event: UserCreatedEvent): Promise<void> {
    try {
      const eventWithAvatar = event as UserCreatedEvent & {
        avatar?: string;
        avatarUrl?: string;
      };
      const avatarUrl = eventWithAvatar.avatarUrl ?? eventWithAvatar.avatar;
      await this.channelService.createDefaultChannelForUser({
        userId: event.userId,
        displayName: event.displayName,
        userName: event.userName,
        email: event.email,
        ...(avatarUrl !== undefined ? { avatarUrl } : {}),
      });
    } catch (error) {
      this.logger.error(
        `Failed to auto-provision channel for userId=${event?.userId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @OnEvent(UserUpdatedEvent.EVENT_NAME)
  async handleUserUpdated(event: UserUpdatedEvent): Promise<void> {
    if (event.avatar === undefined) {
      return;
    }
    try {
      await this.channelService.syncAvatarFromUser(event.userId, event.avatar);
    } catch (error) {
      this.logger.error(
        `Failed to sync channel avatar for userId=${event?.userId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @OnEvent(VideoProcessCompletedEvent.EVENT_NAME)
  async handleVideoProcessCompleted(
    event: VideoProcessCompletedEvent,
  ): Promise<void> {
    try {
      await this.channelService.adjustVideoCount(event.authorId, 1);
    } catch (error) {
      this.logger.error(
        `Failed to increment video count for authorId=${event?.authorId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  @OnEvent(VideoDeletedEvent.EVENT_NAME)
  async handleVideoDeleted(event: VideoDeletedEvent): Promise<void> {
    try {
      await this.channelService.adjustVideoCount(event.authorId, -1);
    } catch (error) {
      this.logger.error(
        `Failed to decrement video count for authorId=${event?.authorId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

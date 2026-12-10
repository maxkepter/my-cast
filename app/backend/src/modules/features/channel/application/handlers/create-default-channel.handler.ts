import { Injectable, Logger } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler.interface';
import { UserCreatedEvent } from '../../../user/domain/events/user-created.event';
import { ChannelService } from '../services/channel.service';

@Injectable()
export class CreateDefaultChannelHandler implements EventHandler<UserCreatedEvent> {
  private readonly logger = new Logger(CreateDefaultChannelHandler.name);

  constructor(private readonly channelService: ChannelService) {}

  async handle(event: UserCreatedEvent): Promise<void> {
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
      throw error;
    }
  }
}

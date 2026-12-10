import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { UserService } from '../services/user.service';

interface ChannelAvatarUpdatedPayload {
  ownerId: string;
  channelId: string;
  avatarUrl: string;
}

@Injectable()
export class UserEventsHandler {
  private readonly logger = new Logger(UserEventsHandler.name);

  constructor(private readonly userService: UserService) {}

  @OnEvent('channel.avatar.updated')
  async handleChannelAvatarUpdated(
    event: ChannelAvatarUpdatedPayload,
  ): Promise<void> {
    if (!event?.ownerId || event.avatarUrl === undefined) {
      return;
    }

    try {
      await this.userService.syncAvatarFromChannel(
        event.ownerId,
        event.avatarUrl,
      );
    } catch (error) {
      this.logger.error(
        `Failed to sync avatar for userId=${event.ownerId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

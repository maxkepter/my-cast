import { Injectable, Logger } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler.interface';
import { ChannelAvatarUpdatedEvent } from '../../../channel/contracts/channel-events.contract';
import { UserService } from '../services/user.service';

@Injectable()
export class SyncUserAvatarHandler implements EventHandler<ChannelAvatarUpdatedEvent> {
  private readonly logger = new Logger(SyncUserAvatarHandler.name);

  constructor(private readonly userService: UserService) {}

  async handle(event: ChannelAvatarUpdatedEvent): Promise<void> {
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
      throw error;
    }
  }
}

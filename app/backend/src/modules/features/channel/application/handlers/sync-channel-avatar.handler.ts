import { Injectable, Logger } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler.interface';
import { UserUpdatedEvent } from '../../../user/domain/events/user-updated.event';
import { ChannelService } from '../services/channel.service';

@Injectable()
export class SyncChannelAvatarHandler implements EventHandler<UserUpdatedEvent> {
  private readonly logger = new Logger(SyncChannelAvatarHandler.name);

  constructor(private readonly channelService: ChannelService) {}

  async handle(event: UserUpdatedEvent): Promise<void> {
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
      throw error;
    }
  }
}

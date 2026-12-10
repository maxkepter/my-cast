import { Injectable } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler';
import { UserUpdatedEvent } from '../../../user/domain/events/user-updated.event';
import { ChannelService } from '../services/channel.service';

@Injectable()
export class SyncChannelAvatarHandler extends EventHandler<UserUpdatedEvent> {
  constructor(private readonly channelService: ChannelService) {
    super(SyncChannelAvatarHandler.name);
  }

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

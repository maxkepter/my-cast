import { Injectable, Logger } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler.interface';
import { VideoDeletedEvent } from '../../../video/domain/events/video-deleted.event';
import { ChannelService } from '../services/channel.service';

@Injectable()
export class DecrementChannelVideoCountHandler implements EventHandler<VideoDeletedEvent> {
  private readonly logger = new Logger(DecrementChannelVideoCountHandler.name);

  constructor(private readonly channelService: ChannelService) {}

  async handle(event: VideoDeletedEvent): Promise<void> {
    try {
      await this.channelService.adjustVideoCount(event.authorId, -1);
    } catch (error) {
      this.logger.error(
        `Failed to decrement video count for authorId=${event?.authorId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}

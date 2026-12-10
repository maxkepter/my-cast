import { Injectable } from '@nestjs/common';
import { EventHandler } from '../../../../../common/application/event/event-handler';
import { VideoProcessCompletedEvent } from '../../../video/domain/events/video-process-completed.event';
import { ChannelService } from '../services/channel.service';

@Injectable()
export class IncrementChannelVideoCountHandler extends EventHandler<VideoProcessCompletedEvent> {
  constructor(private readonly channelService: ChannelService) {
    super(IncrementChannelVideoCountHandler.name);
  }

  async handle(event: VideoProcessCompletedEvent): Promise<void> {
    try {
      await this.channelService.adjustVideoCount(event.authorId, 1);
    } catch (error) {
      this.logger.error(
        `Failed to increment video count for authorId=${event?.authorId}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }
}

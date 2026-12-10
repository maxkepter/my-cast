import { DomainEvent } from '../../../../../common/domain/domain-event';
import { VideoProcessFailureStage } from '../enums/video-process-failure-stage.enum';

export class VideoProcessFailedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'video.process.failed';

  constructor(
    public readonly videoId: string,
    public readonly reason: string,
    public readonly authorId?: string,
    public readonly videoKey?: string,
    public readonly errorCode?: string,
    public readonly stage?: VideoProcessFailureStage,
  ) {
    super();
  }

  getEventName(): string {
    return VideoProcessFailedEvent.EVENT_NAME;
  }
}

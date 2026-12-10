import { DomainEvent } from '../../../../../common/domain/domain-event';

export class VideoRemovedFromPlaylistEvent extends DomainEvent {
  static readonly EVENT_NAME = 'playlist.video_removed';

  constructor(
    public readonly playlistId: string,
    public readonly videoId: string,
    public readonly authorId: string,
  ) {
    super();
  }

  getEventName(): string {
    return VideoRemovedFromPlaylistEvent.EVENT_NAME;
  }
}

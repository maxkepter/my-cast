import { DomainEvent } from '../../../../../common/domain/domain-event';

export class PlaylistUpdatedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'playlist.updated';

  constructor(
    public readonly playlistId: string,
    public readonly authorId: string,
    public readonly title: string,
  ) {
    super();
  }

  getEventName(): string {
    return PlaylistUpdatedEvent.EVENT_NAME;
  }
}

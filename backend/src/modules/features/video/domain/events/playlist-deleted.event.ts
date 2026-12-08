import { DomainEvent } from '../../../../../common/domain/domain-event';

export class PlaylistDeletedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'playlist.deleted';

  constructor(
    public readonly playlistId: string,
    public readonly authorId: string,
  ) {
    super();
  }

  getEventName(): string {
    return PlaylistDeletedEvent.EVENT_NAME;
  }
}

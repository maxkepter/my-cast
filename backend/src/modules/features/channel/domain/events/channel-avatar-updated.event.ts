import { DomainEvent } from '../../../../../common/domain/domain-event';

export class ChannelAvatarUpdatedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'channel.avatar.updated';

  constructor(
    public readonly ownerId: string,
    public readonly channelId: string,
    public readonly avatarUrl: string,
  ) {
    super();
  }

  getEventName(): string {
    return ChannelAvatarUpdatedEvent.EVENT_NAME;
  }
}

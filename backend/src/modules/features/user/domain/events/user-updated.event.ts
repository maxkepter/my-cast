import { DomainEvent } from '../../../../../common/domain/domain-event';

export class UserUpdatedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'user.updated';

  constructor(
    public readonly userId: string,
    public readonly displayName?: string,
    public readonly avatar?: string,
  ) {
    super();
  }

  getEventName(): string {
    return UserUpdatedEvent.EVENT_NAME;
  }
}

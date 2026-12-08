import { DomainEvent } from '../../../../../common/domain/domain-event';

export class UserUnblockedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'user.unblocked';

  constructor(
    public readonly blockerId: string,
    public readonly blockedId: string,
  ) {
    super();
  }

  getEventName(): string {
    return UserUnblockedEvent.EVENT_NAME;
  }
}

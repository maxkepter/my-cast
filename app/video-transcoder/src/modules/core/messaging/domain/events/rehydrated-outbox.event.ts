import { DomainEvent } from '../../../../../common/domain/domain-event';
import { OutboxRes } from '../../dtos/res.dto';

export class RehydratedOutboxEvent extends DomainEvent {
  constructor(private readonly outboxMessage: OutboxRes) {
    super();
    (this as { id: string }).id = outboxMessage.eventId;
  }

  getEventName(): string {
    return this.outboxMessage.eventType;
  }

  override serialize(): string {
    return this.outboxMessage.payload;
  }
}

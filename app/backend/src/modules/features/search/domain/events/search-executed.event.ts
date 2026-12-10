import { DomainEvent } from '../../../../../common/domain/domain-event';
import { SearchResultType } from '../enums/search-result-type.enum';

export class SearchExecutedEvent extends DomainEvent {
  static readonly EVENT_NAME = 'search.executed';

  constructor(
    public readonly query: string,
    public readonly resultType: SearchResultType,
    public readonly totalResults: number,
    public readonly userId: string | null,
    public readonly executedAt: Date = new Date(),
  ) {
    super();
  }

  getEventName(): string {
    return SearchExecutedEvent.EVENT_NAME;
  }
}

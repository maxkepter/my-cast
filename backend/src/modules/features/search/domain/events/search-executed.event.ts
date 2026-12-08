import { SearchResultType } from '../enums/search-result-type.enum';

export class SearchExecutedEvent {
  constructor(
    public readonly query: string,
    public readonly resultType: SearchResultType,
    public readonly totalResults: number,
    public readonly userId: string | null,
    public readonly executedAt: Date = new Date(),
  ) {}
}

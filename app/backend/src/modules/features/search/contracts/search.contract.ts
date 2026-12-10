import { SearchQueryReqDto, SearchSuggestionsReqDto } from '../dtos/req.dto';
import { SearchResDto, SearchSuggestionsResDto } from '../dtos/res.dto';

export const SEARCH_CONTRACT = Symbol('SEARCH_CONTRACT');

export interface SearchContract {
  search(
    req: SearchQueryReqDto,
    viewerId?: string | null,
  ): Promise<SearchResDto>;
  getSuggestions(
    req: SearchSuggestionsReqDto,
  ): Promise<SearchSuggestionsResDto>;
}

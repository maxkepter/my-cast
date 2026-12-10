import { SearchQueryReq, SearchSuggestionsReq } from '../dtos/req.dto';
import { SearchRes, SearchSuggestionsRes } from '../dtos/res.dto';

export const SEARCH_CONTRACT = Symbol('SEARCH_CONTRACT');

export interface SearchContract {
  search(req: SearchQueryReq, viewerId?: string | null): Promise<SearchRes>;
  getSuggestions(req: SearchSuggestionsReq): Promise<SearchSuggestionsRes>;
}

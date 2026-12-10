import { SearchSuggestionsReq } from '../../dtos/req.dto';
import { SearchSuggestionsRes } from '../../dtos/res.dto';

export interface GetSearchSuggestionsUseCase {
  getSuggestions(req: SearchSuggestionsReq): Promise<SearchSuggestionsRes>;
}

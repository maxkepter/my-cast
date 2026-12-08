import { SearchSuggestionsReqDto } from '../../dtos/req.dto';
import { SearchSuggestionsResDto } from '../../dtos/res.dto';

export interface GetSearchSuggestionsUseCase {
  getSuggestions(req: SearchSuggestionsReqDto): Promise<SearchSuggestionsResDto>;
}

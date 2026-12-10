import { SearchQueryReq } from '../../dtos/req.dto';
import { SearchRes } from '../../dtos/res.dto';

export interface SearchCatalogUseCase {
  search(req: SearchQueryReq, viewerId?: string | null): Promise<SearchRes>;
}

import { SearchQueryReqDto } from '../../dtos/req.dto';
import { SearchResDto } from '../../dtos/res.dto';

export interface SearchCatalogUseCase {
  search(req: SearchQueryReqDto, viewerId?: string | null): Promise<SearchResDto>;
}

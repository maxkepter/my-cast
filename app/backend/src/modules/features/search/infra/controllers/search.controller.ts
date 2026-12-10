import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  OptionalJwtGuard,
} from '../../../auth/contracts/auth.contract';
import { SearchService } from '../../application/services/search.service';
import { SearchQueryReq, SearchSuggestionsReq } from '../../dtos/req.dto';
import { SearchRes, SearchSuggestionsRes } from '../../dtos/res.dto';

@Controller(['search', 'api/search'])
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('suggestions')
  async getSuggestions(
    @Query() query: SearchSuggestionsReq,
  ): Promise<SearchSuggestionsRes> {
    return this.searchService.getSuggestions(query);
  }

  @Get()
  @UseGuards(OptionalJwtGuard)
  async search(
    @Query() query: SearchQueryReq,
    @CurrentUser('userId') viewerId?: string | null,
  ): Promise<SearchRes> {
    return this.searchService.search(query, viewerId ?? null);
  }
}

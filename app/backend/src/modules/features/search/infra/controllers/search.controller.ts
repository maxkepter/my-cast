import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../../auth/contracts/auth.contract';
import { SearchService } from '../../application/services/search.service';
import { SearchQueryReqDto, SearchSuggestionsReqDto } from '../../dtos/req.dto';
import { SearchResDto, SearchSuggestionsResDto } from '../../dtos/res.dto';
import { OptionalJwtGuard } from '../guards/optional-jwt.guard';

@Controller(['search', 'api/search'])
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('suggestions')
  async getSuggestions(
    @Query() query: SearchSuggestionsReqDto,
  ): Promise<SearchSuggestionsResDto> {
    return this.searchService.getSuggestions(query);
  }

  @Get()
  @UseGuards(OptionalJwtGuard)
  async search(
    @Query() query: SearchQueryReqDto,
    @CurrentUser('userId') viewerId?: string | null,
  ): Promise<SearchResDto> {
    return this.searchService.search(query, viewerId ?? null);
  }
}

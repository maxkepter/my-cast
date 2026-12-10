import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SearchResultType } from '../domain/enums/search-result-type.enum';
import { SearchSortBy } from '../domain/enums/search-sort-by.enum';

export class SearchQueryReqDto {
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @MaxLength(120)
  q!: string;

  @IsOptional()
  @IsEnum(SearchResultType)
  type?: SearchResultType = SearchResultType.ALL;

  @IsOptional()
  @IsEnum(SearchSortBy)
  sort?: SearchSortBy = SearchSortBy.RELEVANCE;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  size?: number = 20;
}

export class SearchSuggestionsReqDto {
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : ''))
  @MaxLength(120)
  q?: string = '';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(15)
  limit?: number = 8;
}

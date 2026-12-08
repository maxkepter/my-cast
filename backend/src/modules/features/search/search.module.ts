import { Module } from '@nestjs/common';
import { CacheModule } from '../../core/cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { ChannelModule } from '../channel/channel.module';
import { VideoModule } from '../video/video.module';
import { SearchService } from './application/services/search.service';
import { SearchRankingService } from './domain/services/search-ranking.service';
import { SearchController } from './infra/controllers/search.controller';
import { OptionalJwtGuard } from './infra/guards/optional-jwt.guard';

@Module({
  imports: [VideoModule, ChannelModule, AuthModule, CacheModule],
  controllers: [SearchController],
  providers: [SearchRankingService, SearchService, OptionalJwtGuard],
  exports: [SearchService],
})
export class SearchModule {}

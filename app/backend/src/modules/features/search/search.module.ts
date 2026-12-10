import { Module } from '@nestjs/common';
import { CacheModule } from '../../core/cache/cache.module';
import { MessagingModule } from '../../core/messaging';
import { AuthModule } from '../auth/auth.module';
import { ChannelModule } from '../channel/channel.module';
import { VideoModule } from '../video/video.module';
import { SearchService } from './application/services/search.service';
import { SEARCH_CONTRACT } from './contracts/search.contract';
import { SearchRankingService } from './domain/services/search-ranking.service';
import { SearchController } from './infra/controllers/search.controller';
import { SEARCH_MESSAGING_TOPOLOGY } from './infra/messaging/search-messaging.topology';

@Module({
  imports: [
    VideoModule,
    ChannelModule,
    AuthModule,
    CacheModule,
    MessagingModule.forFeature(SEARCH_MESSAGING_TOPOLOGY),
  ],
  controllers: [SearchController],
  providers: [
    SearchRankingService,
    SearchService,
    { provide: SEARCH_CONTRACT, useExisting: SearchService },
  ],
  exports: [SEARCH_CONTRACT],
})
export class SearchModule {}

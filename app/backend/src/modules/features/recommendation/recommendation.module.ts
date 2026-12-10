import { Module } from '@nestjs/common';
import { CacheModule } from '../../core/cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { ChannelModule } from '../channel/channel.module';
import { VideoModule } from '../video/video.module';
import { RecommendationService } from './application/services/recommendation.service';
import { RECOMMENDATION_CONTRACT } from './contracts/recommendation.contract';
import { RecommendationMixerService } from './domain/services/recommendation-mixer.service';
import { RecommendationController } from './infra/controllers/recommendation.controller';

@Module({
  imports: [VideoModule, ChannelModule, AuthModule, CacheModule],
  controllers: [RecommendationController],
  providers: [
    RecommendationMixerService,
    RecommendationService,
    { provide: RECOMMENDATION_CONTRACT, useExisting: RecommendationService },
  ],
  exports: [RECOMMENDATION_CONTRACT],
})
export class RecommendationModule {}

import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { ChannelModule } from './channel/channel.module';
import { InteractionModule } from './interaction/interaction.module';
import { RecommendationModule } from './recommendation/recommendation.module';
import { SearchModule } from './search/search.module';
import { UserModule } from './user/user.module';
import { VideoModule } from './video/video.module';

@Module({
  imports: [
    AuthModule,
    ChannelModule,
    InteractionModule,
    RecommendationModule,
    SearchModule,
    UserModule,
    VideoModule,
  ],
  controllers: [],
  providers: [],
  exports: [
    AuthModule,
    ChannelModule,
    InteractionModule,
    RecommendationModule,
    SearchModule,
    UserModule,
    VideoModule,
  ],
})
export class FeaturesModule {}

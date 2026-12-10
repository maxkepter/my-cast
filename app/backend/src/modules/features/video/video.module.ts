import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Video } from './domain/entities/video.entity';
import { Playlist } from './domain/entities/playlist.entity';
import { WatchHistory } from './domain/entities/watch-history.entity';
import { VideoReaction } from './domain/entities/video-reaction.entity';
import { VideoShare } from './domain/entities/video-share.entity';
import { VideoDailyView } from './domain/entities/video-daily-view.entity';
import { VideoUploadPolicy } from './domain/policies/video-upload.policy';
import { VideoPlaybackPolicy } from './domain/policies/video-playback.policy';
import { HlsManifestRewriter } from './domain/services/hls-manifest-rewriter';

import { VideoService } from './application/services/video.service';
import { VideoAssetUrlService } from './application/services/video-asset-url.service';
import { PlaybackTokenService } from './application/services/playback-token.service';
import { VideoPlaybackService } from './application/services/video-playback.service';
import { VideoUploadService } from './application/services/video-upload.service';
import { VideoStatusStreamService } from './application/services/video-status-stream.service';
import { VideoInteractionService } from './application/services/video-interaction.service';
import { PlaylistService } from './application/services/playlist.service';
import { WatchHistoryService } from './application/services/watch-history.service';
import { VideoSearchQueryService } from './application/services/video-search-query.service';
import { VIDEO_QUERY_CONTRACT } from './contracts/video-query.contract';
import { VIDEO_SEARCH_CONTRACT } from './contracts/video-search.contract';
import { VideoProcessCompletedHandler } from './application/handlers/video-process-completed.handler';
import { VideoProcessFailedHandler } from './application/handlers/video-process-failed.handler';

import { VideoController } from './infra/controllers/video.controller';
import { VideoPlaybackController } from './infra/controllers/video-playback.controller';
import { VideoInteractionController } from './infra/controllers/video-interaction.controller';
import { PlaylistController } from './infra/controllers/playlist.controller';
import { WatchHistoryController } from './infra/controllers/watch-history.controller';
import { VideoWebhookController } from './infra/controllers/video-webhook.controller';
import { VideoProcessCompletedConsumer } from './infra/listeners/video-process-completed.consumer';
import { VideoProcessFailedConsumer } from './infra/listeners/video-process-failed.consumer';
import { VideoTranscodeDlqConsumer } from './infra/listeners/video-transcode-dlq.consumer';

import { AuthModule } from '../auth/auth.module';
import { ChannelModule } from '../channel/channel.module';
import { CacheModule } from '../../core/cache/cache.module';
import { InteractionModule } from '../interaction/interaction.module';
import { StorageModule } from '../../core/storage';
import { MessagingModule } from '../../core/messaging';
import { VIDEO_MESSAGING_TOPOLOGY } from './infra/messaging/video-messaging.topology';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Video,
      Playlist,
      WatchHistory,
      VideoReaction,
      VideoShare,
      VideoDailyView,
    ]),
    ConfigModule,
    AuthModule,
    ChannelModule,
    CacheModule,
    forwardRef(() => InteractionModule),
    StorageModule,
    MessagingModule.forFeature(VIDEO_MESSAGING_TOPOLOGY),
  ],
  controllers: [
    VideoController,
    VideoPlaybackController,
    VideoInteractionController,
    PlaylistController,
    WatchHistoryController,
    VideoWebhookController,
  ],
  providers: [
    VideoService,
    {
      provide: VIDEO_QUERY_CONTRACT,
      useExisting: VideoService,
    },
    VideoSearchQueryService,
    {
      provide: VIDEO_SEARCH_CONTRACT,
      useExisting: VideoSearchQueryService,
    },
    VideoUploadPolicy,
    VideoPlaybackPolicy,
    HlsManifestRewriter,
    VideoAssetUrlService,
    PlaybackTokenService,
    VideoPlaybackService,
    VideoUploadService,
    VideoStatusStreamService,
    VideoProcessFailedHandler,
    VideoProcessFailedConsumer,
    VideoTranscodeDlqConsumer,
    VideoProcessCompletedHandler,
    VideoProcessCompletedConsumer,
    VideoInteractionService,
    PlaylistService,
    WatchHistoryService,
  ],
  exports: [
    TypeOrmModule,
    VIDEO_QUERY_CONTRACT,
    VIDEO_SEARCH_CONTRACT,
    VideoService,
    VideoSearchQueryService,
    VideoPlaybackService,
    VideoUploadService,
    VideoStatusStreamService,
    VideoInteractionService,
    PlaylistService,
    WatchHistoryService,
  ],
})
export class VideoModule {}

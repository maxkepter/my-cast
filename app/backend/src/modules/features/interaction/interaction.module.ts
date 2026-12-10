import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Entities
import { Comment } from './domain/entities/comment.entity';
import { ContentReport } from './domain/entities/content-report.entity';
import { UserBlock } from './domain/entities/user-block.entity';

// Domain Services & Policies
import { CommentAuthorizationPolicy } from './domain/services/comment-authorization.policy';

// Contracts
import { USER_BLOCK_QUERY_CONTRACT } from './contracts/user-block-query.contract';

// Upstream Modules (Module CHỈ ĐƯỢC IMPORT MODULE)
import { VideoModule } from '../video/video.module';
import { AuthModule } from '../auth/auth.module';
import { UserModule } from '../user/user.module';
import { ChannelModule } from '../channel/channel.module';
import { CacheModule } from '../../core/cache/cache.module';
import { MessagingModule } from '../../core/messaging';
import { INTERACTION_MESSAGING_TOPOLOGY } from './infra/messaging/interaction-messaging.topology';

// Application Services
import {
  CommentService,
  ContentReportService,
  UserBlockService,
} from './application/services';

// Controllers
import {
  CommentController,
  ContentReportController,
  UserBlockController,
} from './infra/controllers';

// Guards
import { OptionalJwtGuard } from './infra/guards/optional-jwt.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([Comment, ContentReport, UserBlock]),
    forwardRef(() => VideoModule),
    AuthModule,
    UserModule,
    ChannelModule,
    CacheModule,
    MessagingModule.forFeature(INTERACTION_MESSAGING_TOPOLOGY),
  ],
  controllers: [
    CommentController,
    ContentReportController,
    UserBlockController,
  ],
  providers: [
    CommentAuthorizationPolicy,
    CommentService,
    ContentReportService,
    UserBlockService,
    {
      provide: USER_BLOCK_QUERY_CONTRACT,
      useExisting: UserBlockService,
    },
    OptionalJwtGuard,
  ],
  exports: [
    TypeOrmModule,
    USER_BLOCK_QUERY_CONTRACT,
    CommentService,
    ContentReportService,
    UserBlockService,
    CommentAuthorizationPolicy,
  ],
})
export class InteractionModule {}

import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Comment } from '../../domain/entities/comment.entity';
import { CommentStatus } from '../../domain/enums/comment-status.enum';
import { CommentAuthorizationPolicy } from '../../domain/services/comment-authorization.policy';
import { CommentCreatedEvent } from '../../domain/events/comment-created.event';
import { CommentDeletedEvent } from '../../domain/events/comment-deleted.event';
import { CommentContent } from '../../domain/value-objects/comment-content.vo';
import { CreateCommentReqDto, UpdateCommentReqDto } from '../../dtos/req.dto';
import { CommentItemResDto } from '../../dtos/res.dto';
import { ViewCommentsUseCase } from '../usecases/view-comments.usecase';
import { CreateCommentUseCase } from '../usecases/create-comment.usecase';
import { UpdateCommentUseCase } from '../usecases/update-comment.usecase';
import { DeleteCommentUseCase } from '../usecases/delete-comment.usecase';
import {
  EVENT_STREAM_SERVICE,
  EventStreamServiceContract,
} from '../../../../core/messaging';
import { Role } from '../../../auth/contracts/auth.contract';
import { VideoService } from '../../../video/application/services/video.service';
import {
  USER_QUERY_CONTRACT,
  UserQueryContract,
} from '../../../user/contracts/user-query.contract';
import {
  CHANNEL_QUERY_CONTRACT,
  ChannelQueryContract,
} from '../../../channel/contracts/channel-query.contract';
import { UserBlockService } from './user-block.service';

@Injectable()
export class CommentService
  implements
    ViewCommentsUseCase,
    CreateCommentUseCase,
    UpdateCommentUseCase,
    DeleteCommentUseCase
{
  constructor(
    @InjectRepository(Comment)
    private readonly commentRepo: Repository<Comment>,
    @Inject(EVENT_STREAM_SERVICE)
    private readonly eventStreamService: EventStreamServiceContract,
    private readonly videoService: VideoService,
    private readonly userBlockService: UserBlockService,
    @Optional()
    @Inject(USER_QUERY_CONTRACT)
    private readonly userQuery?: UserQueryContract,
    @Optional()
    @Inject(CHANNEL_QUERY_CONTRACT)
    private readonly channelQuery?: ChannelQueryContract,
  ) {}

  execute(
    videoId: string,
    parentId?: string | null,
    page?: number,
    limit?: number,
  ): Promise<CommentItemResDto[]>;
  execute(
    authorId: string,
    dto: CreateCommentReqDto,
  ): Promise<CommentItemResDto>;
  execute(
    commentId: string,
    authorId: string,
    dto: UpdateCommentReqDto,
  ): Promise<CommentItemResDto>;
  execute(
    commentId: string,
    currentUserId: string,
    currentUserRole?: string,
  ): Promise<boolean>;
  async execute(...args: any[]): Promise<any> {
    if (
      args.length === 2 &&
      typeof args[1] === 'object' &&
      args[1] !== null &&
      'content' in args[1] &&
      'videoId' in args[1]
    ) {
      return this.createComment(args[0], args[1]);
    }
    if (
      args.length === 3 &&
      typeof args[2] === 'object' &&
      args[2] !== null &&
      'content' in args[2]
    ) {
      return this.updateComment(args[0], args[1], args[2]);
    }
    if (
      (args.length === 2 ||
        (args.length === 3 && typeof args[2] === 'string')) &&
      typeof args[0] === 'string' &&
      typeof args[1] === 'string'
    ) {
      return this.deleteComment(args[0], args[1], args[2]);
    }
    return this.viewComments(args[0], args[1], args[2], args[3]);
  }

  async viewComments(
    videoId: string,
    parentId?: string | null,
    page = 1,
    limit = 20,
  ): Promise<CommentItemResDto[]> {
    const pageNum = Math.max(1, page || 1);
    const limitNum = Math.max(1, limit || 20);
    const skip = (pageNum - 1) * limitNum;

    const comments = await this.commentRepo.find({
      where: {
        videoId,
        status: CommentStatus.VISIBLE,
        parentId: parentId ? parentId : IsNull(),
      },
      order: {
        createdAt: 'DESC',
      },
      skip,
      take: limitNum,
    });

    return this.hydrateAuthorMetadata(comments);
  }

  async createComment(
    authorId: string,
    dto: CreateCommentReqDto,
  ): Promise<CommentItemResDto> {
    const videoInfo = await this.videoService.getVideoBasicInfo(dto.videoId);
    if (!videoInfo) {
      throw new NotFoundException('Video not found');
    }
    if (!videoInfo.isActive || !videoInfo.isCommentsAllowed) {
      throw new ForbiddenException('Comments are disabled for this video');
    }

    if (videoInfo.authorId !== authorId) {
      const isBlocked = await this.userBlockService.isUserBlocked(
        videoInfo.authorId,
        authorId,
      );
      if (isBlocked) {
        throw new ForbiddenException(
          'You are blocked from interacting with this channel',
        );
      }
    }

    let targetParentId: string | null = null;
    if (dto.parentId) {
      const requestedParent = await this.commentRepo.findOne({
        where: {
          commentId: dto.parentId,
          videoId: dto.videoId,
          status: CommentStatus.VISIBLE,
        },
      });
      if (!requestedParent) {
        throw new NotFoundException('Parent comment not found');
      }

      let rootParent = requestedParent;
      if (requestedParent.parentId) {
        const foundRoot = await this.commentRepo.findOne({
          where: {
            commentId: requestedParent.parentId,
            videoId: dto.videoId,
            status: CommentStatus.VISIBLE,
          },
        });
        if (!foundRoot) {
          throw new NotFoundException('Parent comment not found');
        }
        rootParent = foundRoot;
      }

      targetParentId = rootParent.commentId;
      rootParent.incrementReplies();
      await this.commentRepo.save(rootParent);
    }

    const comment = Comment.create(
      undefined,
      dto.videoId,
      authorId,
      dto.content,
      targetParentId,
    );
    const saved = await this.commentRepo.save(comment);

    await this.eventStreamService.publish(
      new CommentCreatedEvent(
        saved.commentId,
        saved.videoId,
        saved.authorId,
        saved.parentId,
      ),
    );

    const [hydrated] = await this.hydrateAuthorMetadata([saved]);
    return hydrated;
  }

  async updateComment(
    commentId: string,
    authorId: string,
    dto: UpdateCommentReqDto,
  ): Promise<CommentItemResDto> {
    const comment = await this.commentRepo.findOne({
      where: { commentId },
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }
    if (comment.authorId !== authorId) {
      throw new ForbiddenException('Only the author can edit this comment');
    }

    comment.editContent(dto.content);
    const saved = await this.commentRepo.save(comment);

    const [hydrated] = await this.hydrateAuthorMetadata([saved]);
    return hydrated;
  }

  async deleteComment(
    commentId: string,
    currentUserId: string,
    currentUserRole?: string,
  ): Promise<boolean> {
    const comment = await this.commentRepo.findOne({
      where: { commentId },
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    const videoInfo = await this.videoService.getVideoBasicInfo(
      comment.videoId,
    );
    if (!videoInfo) {
      throw new NotFoundException('Video not found');
    }

    const canDelete = CommentAuthorizationPolicy.canDelete(
      comment,
      currentUserId,
      videoInfo.authorId,
      currentUserRole,
    );
    if (!canDelete) {
      throw new ForbiddenException(
        'You do not have permission to delete this comment',
      );
    }

    const isAuthor = currentUserId === comment.authorId;
    const isDeletedByCreator =
      currentUserId === videoInfo.authorId && !isAuthor;
    const isStaffOrMod =
      !isAuthor &&
      !isDeletedByCreator &&
      currentUserRole !== undefined &&
      [Role.ADMIN as string, Role.MODERATOR as string, 'STAFF'].includes(
        currentUserRole,
      );

    if (isAuthor) {
      comment.deleteByAuthor();
    } else if (isDeletedByCreator) {
      comment.deleteByCreator();
    } else if (isStaffOrMod) {
      comment.hideByModerator();
    }

    if (comment.parentId) {
      const parent = await this.commentRepo.findOne({
        where: { commentId: comment.parentId },
      });
      if (parent) {
        parent.decrementReplies();
        await this.commentRepo.save(parent);
      }
    }

    await this.commentRepo.save(comment);

    await this.eventStreamService.publish(
      new CommentDeletedEvent(
        comment.commentId,
        comment.videoId,
        currentUserId,
        isDeletedByCreator,
      ),
    );

    return true;
  }

  private async hydrateAuthorMetadata(
    comments: Comment[],
  ): Promise<CommentItemResDto[]> {
    if (comments.length === 0) {
      return [];
    }

    const authorIds = Array.from(
      new Set(comments.map((c) => c.authorId).filter(Boolean)),
    );

    const [channels, users] = await Promise.all([
      this.channelQuery && authorIds.length > 0
        ? this.channelQuery.getChannelsByOwnerIds(authorIds)
        : Promise.resolve([]),
      this.userQuery && authorIds.length > 0
        ? this.userQuery.getUsersByIds(authorIds)
        : Promise.resolve([]),
    ]);

    const channelMap = new Map(channels.map((ch) => [ch.ownerId, ch]));
    const userMap = new Map(users.map((u) => [u.userId, u]));

    return comments.map((comment) => {
      const channel = channelMap.get(comment.authorId);
      const user = userMap.get(comment.authorId);

      return this.toDto(comment, {
        authorDisplayName: channel?.name || user?.displayName || undefined,
        authorAvatarUrl: channel?.avatarUrl || user?.avatar || undefined,
        authorChannelHandle: channel?.handle ?? null,
      });
    });
  }

  private toDto(
    comment: Comment,
    authorMeta?: {
      authorDisplayName?: string;
      authorAvatarUrl?: string;
      authorChannelHandle?: string | null;
    },
  ): CommentItemResDto {
    const content =
      comment.content instanceof CommentContent
        ? comment.content.getValue()
        : typeof (comment.content as any)?.getValue === 'function'
          ? (comment.content as any).getValue()
          : ((comment.content as any)?.value ?? String(comment.content ?? ''));

    return CommentItemResDto.of({
      commentId: comment.commentId,
      videoId: comment.videoId,
      authorId: comment.authorId,
      authorDisplayName: authorMeta?.authorDisplayName,
      authorAvatarUrl: authorMeta?.authorAvatarUrl,
      authorChannelHandle: authorMeta?.authorChannelHandle,
      content,
      parentId: comment.parentId ?? null,
      status: comment.status,
      repliesCount: comment.repliesCount ?? 0,
      createdAt: comment.createdAt ?? new Date(),
      updatedAt: comment.updatedAt ?? new Date(),
    });
  }
}

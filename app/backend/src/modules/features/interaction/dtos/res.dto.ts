import type { Comment } from '../domain/entities/comment.entity';
import { CommentStatus } from '../domain/enums/comment-status.enum';
import { ReportStatus } from '../domain/enums/report.enum';
import { CommentContent } from '../domain/value-objects/comment-content.vo';

export interface CommentAuthorMeta {
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  authorChannelHandle?: string | null;
}

export interface CommentItemResParams extends CommentAuthorMeta {
  commentId: string;
  videoId: string;
  authorId: string;
  content: string;
  parentId: string | null;
  status: CommentStatus;
  repliesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export class CommentItemRes {
  commentId!: string;
  videoId!: string;
  authorId!: string;
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  authorChannelHandle?: string | null;
  content!: string;
  parentId!: string | null;
  status!: CommentStatus;
  repliesCount!: number;
  createdAt!: Date;
  updatedAt!: Date;

  static of(comment: Comment, authorMeta?: CommentAuthorMeta): CommentItemRes;
  static of(params: CommentItemResParams): CommentItemRes;
  static of(
    source: Comment | CommentItemResParams,
    authorMeta?: CommentAuthorMeta,
  ): CommentItemRes {
    const rawContent = source.content;
    const content =
      typeof rawContent === 'string'
        ? rawContent
        : rawContent instanceof CommentContent
          ? rawContent.getValue()
          : typeof (rawContent as unknown as { getValue?: () => string })
                ?.getValue === 'function'
            ? (rawContent as unknown as { getValue: () => string }).getValue()
            : ((rawContent as unknown as { value?: string })?.value ??
              String(rawContent ?? ''));

    const res = new CommentItemRes();
    res.commentId = source.commentId;
    res.videoId = source.videoId;
    res.authorId = source.authorId;
    res.authorDisplayName =
      authorMeta !== undefined
        ? authorMeta.authorDisplayName
        : (source as CommentItemResParams).authorDisplayName;
    res.authorAvatarUrl =
      authorMeta !== undefined
        ? authorMeta.authorAvatarUrl
        : (source as CommentItemResParams).authorAvatarUrl;
    res.authorChannelHandle =
      authorMeta !== undefined
        ? authorMeta.authorChannelHandle
        : (source as CommentItemResParams).authorChannelHandle;
    res.content = content;
    res.parentId = source.parentId ?? null;
    res.status = source.status;
    res.repliesCount = source.repliesCount ?? 0;
    res.createdAt = source.createdAt ?? new Date();
    res.updatedAt = source.updatedAt ?? new Date();
    return res;
  }
}

export class ReportSubmissionRes {
  reportId!: string;
  status!: ReportStatus;
  submittedAt!: Date;

  static of(
    reportId: string,
    status: ReportStatus,
    submittedAt: Date,
  ): ReportSubmissionRes {
    const res = new ReportSubmissionRes();
    res.reportId = reportId;
    res.status = status;
    res.submittedAt = submittedAt;
    return res;
  }
}

export class BlockStatusRes {
  blockerId!: string;
  blockedId!: string;
  isBlocked!: boolean;

  static of(
    blockerId: string,
    blockedId: string,
    isBlocked: boolean,
  ): BlockStatusRes {
    const res = new BlockStatusRes();
    res.blockerId = blockerId;
    res.blockedId = blockedId;
    res.isBlocked = isBlocked;
    return res;
  }
}

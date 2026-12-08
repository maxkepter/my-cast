export type CommentStatus =
  | "VISIBLE"
  | "DELETED_BY_AUTHOR"
  | "DELETED_BY_CREATOR"
  | "HIDDEN_BY_MODERATION";

export type ReportTargetType = "VIDEO" | "COMMENT";

export type ReportReason =
  "SPAM" | "HARASSMENT" | "HATE_SPEECH" | "VIOLENCE" | "COPYRIGHT" | "OTHER";

export type ReportStatus =
  "PENDING" | "REVIEWED" | "DISMISSED" | "ACTION_TAKEN";

export interface CommentItemRes {
  commentId: string;
  videoId: string;
  authorId: string;
  authorDisplayName?: string;
  authorAvatarUrl?: string;
  authorChannelHandle?: string | null;
  content: string;
  parentId: string | null;
  status: CommentStatus;
  repliesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCommentReq {
  videoId: string;
  content: string;
  parentId?: string;
}

export interface UpdateCommentReq {
  content: string;
}

export interface CreateReportReq {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  description?: string;
}

export interface ReportSubmissionRes {
  reportId: string;
  status: ReportStatus;
  submittedAt: string;
}

export interface BlockUserReq {
  targetUserId: string;
}

export interface BlockStatusRes {
  blockerId: string;
  blockedId: string;
  isBlocked: boolean;
}

export interface InteractionServiceContract {
  viewComments(
    videoId: string,
    parentId?: string,
    page?: number,
    limit?: number,
  ): Promise<CommentItemRes[]>;
  createComment(req: CreateCommentReq): Promise<CommentItemRes>;
  updateComment(
    commentId: string,
    req: UpdateCommentReq,
  ): Promise<CommentItemRes>;
  deleteComment(commentId: string): Promise<void>;
  submitReport(req: CreateReportReq): Promise<ReportSubmissionRes>;
  blockUser(targetUserId: string): Promise<BlockStatusRes>;
  unblockUser(targetUserId: string): Promise<BlockStatusRes>;
}

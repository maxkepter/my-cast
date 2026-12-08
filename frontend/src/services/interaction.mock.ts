import {
  BlockStatusRes,
  CommentItemRes,
  CreateCommentReq,
  CreateReportReq,
  InteractionServiceContract,
  ReportSubmissionRes,
  UpdateCommentReq,
} from "@/types/interaction";

export const mockComments: CommentItemRes[] = [
  {
    commentId: "c-1001",
    videoId: "v-101",
    authorId: "u-viewer-1",
    content:
      "Clean Architecture with NestJS modules makes cross-team boundaries so much clearer.",
    parentId: null,
    status: "VISIBLE",
    repliesCount: 2,
    createdAt: "2026-12-08T08:15:00.000Z",
    updatedAt: "2026-12-08T08:15:00.000Z",
  },
  {
    commentId: "c-1002",
    videoId: "v-101",
    authorId: "u-creator-1",
    content:
      "Thanks! Keeping domain events decoupled from infrastructure adapters is the key.",
    parentId: "c-1001",
    status: "VISIBLE",
    repliesCount: 0,
    createdAt: "2026-12-08T08:30:00.000Z",
    updatedAt: "2026-12-08T08:30:00.000Z",
  },
  {
    commentId: "c-1003",
    videoId: "v-101",
    authorId: "u-viewer-2",
    content: "Totally agree, especially when testing modules in isolation.",
    parentId: "c-1001",
    status: "VISIBLE",
    repliesCount: 0,
    createdAt: "2026-12-08T08:45:00.000Z",
    updatedAt: "2026-12-08T08:45:00.000Z",
  },
  {
    commentId: "c-1004",
    videoId: "v-101",
    authorId: "u-viewer-3",
    content: "Could you share the FFmpeg transcoding pipeline diagram as well?",
    parentId: null,
    status: "VISIBLE",
    repliesCount: 0,
    createdAt: "2026-12-08T09:10:00.000Z",
    updatedAt: "2026-12-08T09:10:00.000Z",
  },
];

export class MockInteractionHttpError extends Error {
  response: {
    status: number;
    data: {
      message: string;
    };
  };

  constructor(status: number, message: string) {
    super(message);
    this.name = "MockInteractionHttpError";
    this.response = {
      status,
      data: { message },
    };
  }
}

export class MockInteractionService implements InteractionServiceContract {
  private comments: CommentItemRes[];
  private blockedIds = new Set<string>();
  private currentUserId = "u-current";

  constructor(initialComments: CommentItemRes[] = mockComments) {
    this.comments = initialComments.map((comment) => ({ ...comment }));
  }

  async viewComments(
    videoId: string,
    parentId?: string,
    page = 1,
    limit = 20,
  ): Promise<CommentItemRes[]> {
    const targetParentId = parentId ?? null;
    const filtered = this.comments.filter(
      (c) => c.videoId === videoId && c.parentId === targetParentId,
    );
    const start = Math.max(0, (page - 1) * limit);
    return filtered.slice(start, start + limit).map((c) => ({ ...c }));
  }

  async createComment(req: CreateCommentReq): Promise<CommentItemRes> {
    let resolvedParentId: string | null = null;

    if (req.parentId) {
      const parent = this.comments.find((c) => c.commentId === req.parentId);
      if (!parent) {
        throw new MockInteractionHttpError(404, "Parent comment not found");
      }
      // BR-INT-04: Enforce max 2-level nesting by attaching to rootParentId
      resolvedParentId = parent.parentId ?? parent.commentId;
      const rootParent = this.comments.find(
        (c) => c.commentId === resolvedParentId,
      );
      if (rootParent) {
        rootParent.repliesCount += 1;
      }
    }

    const now = new Date().toISOString();
    const created: CommentItemRes = {
      commentId: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      videoId: req.videoId,
      authorId: this.currentUserId,
      content: req.content.trim(),
      parentId: resolvedParentId,
      status: "VISIBLE",
      repliesCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.comments.unshift(created);
    return { ...created };
  }

  async updateComment(
    commentId: string,
    req: UpdateCommentReq,
  ): Promise<CommentItemRes> {
    const comment = this.comments.find((c) => c.commentId === commentId);
    if (!comment) {
      throw new MockInteractionHttpError(404, "Comment not found");
    }

    comment.content = req.content.trim();
    comment.updatedAt = new Date().toISOString();
    return { ...comment };
  }

  async deleteComment(commentId: string): Promise<void> {
    const comment = this.comments.find((c) => c.commentId === commentId);
    if (!comment) {
      throw new MockInteractionHttpError(404, "Comment not found");
    }

    comment.status = "DELETED_BY_AUTHOR";
    comment.content = "";
    comment.updatedAt = new Date().toISOString();
  }

  async submitReport(req: CreateReportReq): Promise<ReportSubmissionRes> {
    void req;
    return {
      reportId: `rep-${Date.now()}`,
      status: "PENDING",
      submittedAt: new Date().toISOString(),
    };
  }

  async blockUser(targetUserId: string): Promise<BlockStatusRes> {
    if (targetUserId === this.currentUserId) {
      throw new MockInteractionHttpError(400, "You cannot block yourself");
    }
    this.blockedIds.add(targetUserId);
    return {
      blockerId: this.currentUserId,
      blockedId: targetUserId,
      isBlocked: true,
    };
  }

  async unblockUser(targetUserId: string): Promise<BlockStatusRes> {
    this.blockedIds.delete(targetUserId);
    return {
      blockerId: this.currentUserId,
      blockedId: targetUserId,
      isBlocked: false,
    };
  }
}

export const mockInteractionService = new MockInteractionService();

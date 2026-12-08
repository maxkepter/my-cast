import { apiClient } from "@/lib/api-client";
import { extractApiErrorMessage } from "../lib/http-error";
import {
  BlockStatusRes,
  BlockUserReq,
  CommentItemRes,
  CreateCommentReq,
  CreateReportReq,
  InteractionServiceContract,
  ReportSubmissionRes,
  UpdateCommentReq,
} from "@/types/interaction";

export function getInteractionErrorMessage(error: unknown): string {
  return extractApiErrorMessage(error, {
    nullishFallback: "An unexpected error occurred.",
    fallback: "An unexpected error occurred while processing your request.",
    statusMessages: {
      400: "Invalid request. Please check your input and try again.",
      401: "Please sign in to perform this action.",
      403: "You do not have permission to perform this action.",
      404: "The requested resource was not found.",
      429: "You have already reported this content recently. Please try again later.",
    },
  });
}

export class InteractionService implements InteractionServiceContract {
  async viewComments(
    videoId: string,
    parentId?: string,
    page = 1,
    limit = 20,
  ): Promise<CommentItemRes[]> {
    const params: Record<string, string | number> = { page, limit };
    if (parentId) {
      params.parentId = parentId;
    }

    const response = await apiClient.get<CommentItemRes[]>(
      `/api/comments/video/${videoId}`,
      { params },
    );
    return response.data;
  }

  async createComment(req: CreateCommentReq): Promise<CommentItemRes> {
    const response = await apiClient.post<CommentItemRes>("/api/comments", req);
    return response.data;
  }

  async updateComment(
    commentId: string,
    req: UpdateCommentReq,
  ): Promise<CommentItemRes> {
    const response = await apiClient.patch<CommentItemRes>(
      `/api/comments/${commentId}`,
      req,
    );
    return response.data;
  }

  async deleteComment(commentId: string): Promise<void> {
    await apiClient.delete(`/api/comments/${commentId}`);
  }

  async submitReport(req: CreateReportReq): Promise<ReportSubmissionRes> {
    const response = await apiClient.post<ReportSubmissionRes>(
      "/api/reports",
      req,
    );
    return response.data;
  }

  async blockUser(targetUserId: string): Promise<BlockStatusRes> {
    const body: BlockUserReq = { targetUserId };
    const response = await apiClient.post<BlockStatusRes>(
      "/api/users/blocks",
      body,
    );
    return response.data;
  }

  async unblockUser(targetUserId: string): Promise<BlockStatusRes> {
    const response = await apiClient.delete<BlockStatusRes>(
      `/api/users/blocks/${targetUserId}`,
    );
    return response.data;
  }
}

export const interactionService = new InteractionService();

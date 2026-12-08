import { apiClient } from "@/lib/api-client";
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
import { mockInteractionService } from "./interaction.mock";

export const isMockInteractionEnabled = (): boolean => {
  return process.env.NEXT_PUBLIC_USE_MOCK_INTERACTION === "true";
};

interface HttpErrorShape {
  response?: {
    status?: number;
    data?: {
      code?: string;
      message?: string | string[];
    };
  };
  message?: string;
}

function formatBackendMessage(
  message: string | string[] | undefined,
): string | null {
  if (Array.isArray(message) && message.length > 0) {
    return message.join(", ");
  }
  if (typeof message === "string" && message.trim().length > 0) {
    return message;
  }
  return null;
}

export function getInteractionErrorMessage(error: unknown): string {
  if (!error) {
    return "An unexpected error occurred.";
  }

  const err = error as HttpErrorShape;
  const status = err.response?.status;
  const backendMessage = formatBackendMessage(err.response?.data?.message);

  if (status === 400) {
    return (
      backendMessage ??
      "Invalid request. Please check your input and try again."
    );
  }

  if (status === 401) {
    return backendMessage ?? "Please sign in to perform this action.";
  }

  if (status === 403) {
    return (
      backendMessage ?? "You do not have permission to perform this action."
    );
  }

  if (status === 404) {
    return backendMessage ?? "The requested resource was not found.";
  }

  if (status === 429) {
    return (
      backendMessage ??
      "You have already reported this content recently. Please try again later."
    );
  }

  if (backendMessage) {
    return backendMessage;
  }

  if (typeof err.message === "string" && err.message.trim().length > 0) {
    return err.message;
  }

  return "An unexpected error occurred while processing your request.";
}

export class InteractionService implements InteractionServiceContract {
  async viewComments(
    videoId: string,
    parentId?: string,
    page = 1,
    limit = 20,
  ): Promise<CommentItemRes[]> {
    if (isMockInteractionEnabled()) {
      return mockInteractionService.viewComments(
        videoId,
        parentId,
        page,
        limit,
      );
    }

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
    if (isMockInteractionEnabled()) {
      return mockInteractionService.createComment(req);
    }

    const response = await apiClient.post<CommentItemRes>("/api/comments", req);
    return response.data;
  }

  async updateComment(
    commentId: string,
    req: UpdateCommentReq,
  ): Promise<CommentItemRes> {
    if (isMockInteractionEnabled()) {
      return mockInteractionService.updateComment(commentId, req);
    }

    const response = await apiClient.patch<CommentItemRes>(
      `/api/comments/${commentId}`,
      req,
    );
    return response.data;
  }

  async deleteComment(commentId: string): Promise<void> {
    if (isMockInteractionEnabled()) {
      return mockInteractionService.deleteComment(commentId);
    }

    await apiClient.delete(`/api/comments/${commentId}`);
  }

  async submitReport(req: CreateReportReq): Promise<ReportSubmissionRes> {
    if (isMockInteractionEnabled()) {
      return mockInteractionService.submitReport(req);
    }

    const response = await apiClient.post<ReportSubmissionRes>(
      "/api/reports",
      req,
    );
    return response.data;
  }

  async blockUser(targetUserId: string): Promise<BlockStatusRes> {
    if (isMockInteractionEnabled()) {
      return mockInteractionService.blockUser(targetUserId);
    }

    const body: BlockUserReq = { targetUserId };
    const response = await apiClient.post<BlockStatusRes>(
      "/api/users/blocks",
      body,
    );
    return response.data;
  }

  async unblockUser(targetUserId: string): Promise<BlockStatusRes> {
    if (isMockInteractionEnabled()) {
      return mockInteractionService.unblockUser(targetUserId);
    }

    const response = await apiClient.delete<BlockStatusRes>(
      `/api/users/blocks/${targetUserId}`,
    );
    return response.data;
  }
}

export const interactionService = new InteractionService();

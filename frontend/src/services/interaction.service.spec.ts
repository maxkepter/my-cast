import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api-client";
import {
  getInteractionErrorMessage,
  InteractionService,
  interactionService,
} from "./interaction.service";
import {
  MockInteractionHttpError,
  MockInteractionService,
  mockComments,
} from "./interaction.mock";
import {
  BlockStatusRes,
  CommentItemRes,
  ReportSubmissionRes,
} from "@/types/interaction";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("getInteractionErrorMessage", () => {
  it("handles 400 with backend string, array, and fallback", () => {
    expect(
      getInteractionErrorMessage({
        response: {
          status: 400,
          data: { message: "You cannot block yourself" },
        },
      }),
    ).toBe("You cannot block yourself");

    expect(
      getInteractionErrorMessage({
        response: {
          status: 400,
          data: { message: ["content must be longer than 1 character"] },
        },
      }),
    ).toBe("content must be longer than 1 character");

    expect(
      getInteractionErrorMessage({
        response: { status: 400, data: {} },
      }),
    ).toBe("Invalid request. Please check your input and try again.");
  });

  it("handles 401 unauthorized errors", () => {
    expect(
      getInteractionErrorMessage({
        response: { status: 401, data: {} },
      }),
    ).toBe("Please sign in to perform this action.");

    expect(
      getInteractionErrorMessage({
        response: { status: 401, data: { message: "Token expired" } },
      }),
    ).toBe("Token expired");
  });

  it("handles 403 forbidden / blocked-channel errors", () => {
    expect(
      getInteractionErrorMessage({
        response: {
          status: 403,
          data: {
            message: "You are blocked from interacting with this channel",
          },
        },
      }),
    ).toBe("You are blocked from interacting with this channel");

    expect(
      getInteractionErrorMessage({
        response: { status: 403, data: {} },
      }),
    ).toBe("You do not have permission to perform this action.");
  });

  it("handles 404 not found errors", () => {
    expect(
      getInteractionErrorMessage({
        response: { status: 404, data: { message: "User not found" } },
      }),
    ).toBe("User not found");

    expect(
      getInteractionErrorMessage({
        response: { status: 404, data: {} },
      }),
    ).toBe("The requested resource was not found.");
  });

  it("handles 429 rate-limit errors", () => {
    expect(
      getInteractionErrorMessage({
        response: {
          status: 429,
          data: { message: "You have already reported this content recently" },
        },
      }),
    ).toBe("You have already reported this content recently");

    expect(
      getInteractionErrorMessage({
        response: { status: 429, data: {} },
      }),
    ).toBe(
      "You have already reported this content recently. Please try again later.",
    );
  });

  it("falls back to generic error message or default when error is nullish", () => {
    expect(getInteractionErrorMessage(null)).toBe(
      "An unexpected error occurred.",
    );
    expect(getInteractionErrorMessage(new Error("Network Error"))).toBe(
      "Network Error",
    );
  });
});

describe("InteractionService", () => {
  let service: InteractionService;
  const originalEnv = process.env.NEXT_PUBLIC_USE_MOCK_INTERACTION;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_USE_MOCK_INTERACTION;
    service = new InteractionService();
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.NEXT_PUBLIC_USE_MOCK_INTERACTION = originalEnv;
    } else {
      delete process.env.NEXT_PUBLIC_USE_MOCK_INTERACTION;
    }
  });

  it("exports a singleton interactionService instance", () => {
    expect(interactionService).toBeInstanceOf(InteractionService);
  });

  describe("Comments CRUD", () => {
    it("fetches top-level paginated comments without parentId", async () => {
      const mockRes: CommentItemRes[] = [mockComments[0]];
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: mockRes });

      const result = await service.viewComments("v-101", undefined, 2, 10);

      expect(apiClient.get).toHaveBeenCalledWith("/api/comments/video/v-101", {
        params: { page: 2, limit: 10 },
      });
      expect(result).toEqual(mockRes);
    });

    it("fetches replies when parentId is provided", async () => {
      const mockReplies: CommentItemRes[] = [mockComments[1], mockComments[2]];
      vi.mocked(apiClient.get).mockResolvedValueOnce({ data: mockReplies });

      const result = await service.viewComments("v-101", "c-1001", 1, 20);

      expect(apiClient.get).toHaveBeenCalledWith("/api/comments/video/v-101", {
        params: { parentId: "c-1001", page: 1, limit: 20 },
      });
      expect(result).toEqual(mockReplies);
    });

    it("creates a comment or reply via POST /api/comments", async () => {
      const created: CommentItemRes = {
        ...mockComments[1],
        commentId: "c-new",
        content: "Great explanation!",
      };
      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: created });

      const result = await service.createComment({
        videoId: "v-101",
        content: "Great explanation!",
        parentId: "c-1001",
      });

      expect(apiClient.post).toHaveBeenCalledWith("/api/comments", {
        videoId: "v-101",
        content: "Great explanation!",
        parentId: "c-1001",
      });
      expect(result).toEqual(created);
    });

    it("updates own comment via PATCH /api/comments/:commentId", async () => {
      const updated: CommentItemRes = {
        ...mockComments[0],
        content: "Updated content",
      };
      vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: updated });

      const result = await service.updateComment("c-1001", {
        content: "Updated content",
      });

      expect(apiClient.patch).toHaveBeenCalledWith("/api/comments/c-1001", {
        content: "Updated content",
      });
      expect(result).toEqual(updated);
    });

    it("deletes a comment via DELETE /api/comments/:commentId", async () => {
      vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: undefined });

      await service.deleteComment("c-1001");

      expect(apiClient.delete).toHaveBeenCalledWith("/api/comments/c-1001");
    });

    it("propagates 403 blocked-channel error on createComment", async () => {
      const blockedError = {
        response: {
          status: 403,
          data: {
            message: "You are blocked from interacting with this channel",
          },
        },
      };
      vi.mocked(apiClient.post).mockRejectedValueOnce(blockedError);

      await expect(
        service.createComment({ videoId: "v-101", content: "Hello" }),
      ).rejects.toEqual(blockedError);
    });
  });

  describe("Content Reporting", () => {
    it("submits a VIDEO report via POST /api/reports", async () => {
      const reportRes: ReportSubmissionRes = {
        reportId: "rep-1",
        status: "PENDING",
        submittedAt: "2026-12-08T10:00:00.000Z",
      };
      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: reportRes });

      const result = await service.submitReport({
        targetType: "VIDEO",
        targetId: "v-101",
        reason: "COPYRIGHT",
        description: "Unauthorized re-upload",
      });

      expect(apiClient.post).toHaveBeenCalledWith("/api/reports", {
        targetType: "VIDEO",
        targetId: "v-101",
        reason: "COPYRIGHT",
        description: "Unauthorized re-upload",
      });
      expect(result).toEqual(reportRes);
    });

    it("propagates 429 rate-limit error on duplicate report", async () => {
      const rateLimitError = {
        response: {
          status: 429,
          data: { message: "You have already reported this content recently" },
        },
      };
      vi.mocked(apiClient.post).mockRejectedValueOnce(rateLimitError);

      await expect(
        service.submitReport({
          targetType: "COMMENT",
          targetId: "c-1001",
          reason: "SPAM",
        }),
      ).rejects.toEqual(rateLimitError);
    });
  });

  describe("User Blocking", () => {
    it("blocks a user via POST /api/users/blocks", async () => {
      const blockRes: BlockStatusRes = {
        blockerId: "u-current",
        blockedId: "u-spammer",
        isBlocked: true,
      };
      vi.mocked(apiClient.post).mockResolvedValueOnce({ data: blockRes });

      const result = await service.blockUser("u-spammer");

      expect(apiClient.post).toHaveBeenCalledWith("/api/users/blocks", {
        targetUserId: "u-spammer",
      });
      expect(result).toEqual(blockRes);
    });

    it("unblocks a user via DELETE /api/users/blocks/:targetUserId", async () => {
      const unblockRes: BlockStatusRes = {
        blockerId: "u-current",
        blockedId: "u-spammer",
        isBlocked: false,
      };
      vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: unblockRes });

      const result = await service.unblockUser("u-spammer");

      expect(apiClient.delete).toHaveBeenCalledWith(
        "/api/users/blocks/u-spammer",
      );
      expect(result).toEqual(unblockRes);
    });

    it("propagates 400 self-block error", async () => {
      const selfBlockErr = {
        response: {
          status: 400,
          data: { message: "You cannot block yourself" },
        },
      };
      vi.mocked(apiClient.post).mockRejectedValueOnce(selfBlockErr);

      await expect(service.blockUser("u-current")).rejects.toEqual(
        selfBlockErr,
      );
    });
  });

  describe("Mock mode flag", () => {
    it("delegates to mockInteractionService when NEXT_PUBLIC_USE_MOCK_INTERACTION=true", async () => {
      process.env.NEXT_PUBLIC_USE_MOCK_INTERACTION = "true";

      const comments = await service.viewComments("v-101");

      expect(apiClient.get).not.toHaveBeenCalled();
      expect(comments.length).toBeGreaterThan(0);
    });
  });
});

describe("MockInteractionService", () => {
  it("enforces 2-level reply nesting by attaching replies-to-replies to rootParentId", async () => {
    const mockSvc = new MockInteractionService();
    // c-1002 is already a reply whose parentId is c-1001
    const nestedReply = await mockSvc.createComment({
      videoId: "v-101",
      content: "Replying to a reply",
      parentId: "c-1002",
    });

    expect(nestedReply.parentId).toBe("c-1001");
  });

  it("throws 400 when attempting to block self", async () => {
    const mockSvc = new MockInteractionService();

    await expect(mockSvc.blockUser("u-current")).rejects.toBeInstanceOf(
      MockInteractionHttpError,
    );
  });
});

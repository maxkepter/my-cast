"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ChevronDown,
  Flag,
  Loader2,
  Pencil,
  Reply,
  Send,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import {
  getInteractionErrorMessage,
  interactionService,
} from "@/services/interaction.service";
import { CommentItemRes, CommentStatus } from "@/types/interaction";
import { ReportModal } from "@/components/interaction/report-modal";
import { BlockUserButton } from "@/components/interaction/block-user-button";

const MAX_COMMENT_LENGTH = 2000;
const MODERATOR_ROLES = ["ADMIN", "MODERATOR", "STAFF"];

export interface CommentItemProps {
  comment: CommentItemRes;
  videoId: string;
  videoAuthorId?: string;
  isNested?: boolean;
  onCommentUpdated?: (updated: CommentItemRes) => void;
  onCommentDeleted?: (commentId: string, status: CommentStatus) => void;
  onReplyCreated?: (reply: CommentItemRes) => void;
  onBlockedError?: (message: string) => void;
}

function formatAuthorLabel(authorId: string): string {
  if (!authorId) return "User";
  return authorId.length > 8
    ? `User ${authorId.slice(0, 8)}`
    : `User ${authorId}`;
}

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getTombstoneText(status: CommentStatus): string {
  switch (status) {
    case "DELETED_BY_AUTHOR":
      return "Deleted by author";
    case "DELETED_BY_CREATOR":
      return "Removed by creator";
    case "HIDDEN_BY_MODERATION":
      return "Hidden by moderation";
    default:
      return "";
  }
}

export function CommentItem({
  comment,
  videoId,
  videoAuthorId,
  isNested = false,
  onCommentUpdated,
  onCommentDeleted,
  onReplyCreated,
  onBlockedError,
}: CommentItemProps) {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState(comment.content);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [isReplying, setIsReplying] = useState(false);
  const [replyContent, setReplyContent] = useState("");
  const [isSubmittingReply, setIsSubmittingReply] = useState(false);

  const [isRepliesOpen, setIsRepliesOpen] = useState(false);
  const [isLoadingReplies, setIsLoadingReplies] = useState(false);
  const [repliesLoaded, setRepliesLoaded] = useState(false);
  const [replies, setReplies] = useState<CommentItemRes[]>([]);
  const [repliesCount, setRepliesCount] = useState(comment.repliesCount);

  const [isReportOpen, setIsReportOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  const isAuthor = Boolean(user?.userId && user.userId === comment.authorId);
  const isVideoCreator = Boolean(
    user?.userId && videoAuthorId && user.userId === videoAuthorId,
  );
  const isModerator = Boolean(
    user?.role && MODERATOR_ROLES.includes(user.role.toUpperCase()),
  );
  const isVisible = comment.status === "VISIBLE";

  const canEdit = isAuthenticated && isAuthor && isVisible;
  const canDelete =
    isAuthenticated && isVisible && (isAuthor || isVideoCreator || isModerator);

  const authorLabel =
    comment.authorDisplayName?.trim() || formatAuthorLabel(comment.authorId);
  const authorInitial = authorLabel.charAt(0).toUpperCase();
  const authorHref = comment.authorChannelHandle
    ? `/channel/${encodeURIComponent(comment.authorChannelHandle)}`
    : `/channel/${encodeURIComponent(comment.authorId)}`;
  const isEdited =
    comment.updatedAt &&
    comment.createdAt &&
    comment.updatedAt !== comment.createdAt;

  const handleSaveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = editContent.trim();
    if (!trimmed || trimmed.length > MAX_COMMENT_LENGTH || isSavingEdit) {
      return;
    }

    setIsSavingEdit(true);
    setActionError(null);

    try {
      const updated = await interactionService.updateComment(
        comment.commentId,
        {
          content: trimmed,
        },
      );
      setIsEditing(false);
      onCommentUpdated?.(updated);
    } catch (error: unknown) {
      setActionError(getInteractionErrorMessage(error));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isDeleting) return;

    setIsDeleting(true);
    setActionError(null);

    try {
      await interactionService.deleteComment(comment.commentId);
      const nextStatus: CommentStatus = isAuthor
        ? "DELETED_BY_AUTHOR"
        : isVideoCreator
          ? "DELETED_BY_CREATOR"
          : "HIDDEN_BY_MODERATION";
      setIsConfirmingDelete(false);
      onCommentDeleted?.(comment.commentId, nextStatus);
    } catch (error: unknown) {
      setActionError(getInteractionErrorMessage(error));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenReply = () => {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }
    setActionError(null);
    setIsReplying((prev) => !prev);
  };

  const handleSubmitReply = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = replyContent.trim();
    if (!trimmed || trimmed.length > MAX_COMMENT_LENGTH || isSubmittingReply) {
      return;
    }

    setIsSubmittingReply(true);
    setActionError(null);

    // BR-INT-04: 2-level reply attaches replies-to-replies to rootParentId
    const targetParentId = comment.parentId ?? comment.commentId;

    try {
      const createdReply = await interactionService.createComment({
        videoId,
        content: trimmed,
        parentId: targetParentId,
      });

      setReplyContent("");
      setIsReplying(false);

      if (comment.parentId === null) {
        setReplies((prev) => [...prev, createdReply]);
        setRepliesCount((prev) => prev + 1);
        setIsRepliesOpen(true);
        setRepliesLoaded(true);
      } else {
        onReplyCreated?.(createdReply);
      }
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 403) {
        const blockedMsg = "You are blocked from interacting with this channel";
        setActionError(blockedMsg);
        onBlockedError?.(blockedMsg);
      } else {
        setActionError(getInteractionErrorMessage(error));
      }
    } finally {
      setIsSubmittingReply(false);
    }
  };

  const handleToggleReplies = async () => {
    if (isRepliesOpen) {
      setIsRepliesOpen(false);
      return;
    }

    setIsRepliesOpen(true);
    if (repliesLoaded || isLoadingReplies) {
      return;
    }

    setIsLoadingReplies(true);
    setActionError(null);

    try {
      const fetched = await interactionService.viewComments(
        videoId,
        comment.commentId,
        1,
        50,
      );
      setReplies(fetched);
      setRepliesLoaded(true);
    } catch (error: unknown) {
      setActionError(getInteractionErrorMessage(error));
    } finally {
      setIsLoadingReplies(false);
    }
  };

  const handleNestedReplyUpdated = (updated: CommentItemRes) => {
    setReplies((prev) =>
      prev.map((item) =>
        item.commentId === updated.commentId ? updated : item,
      ),
    );
  };

  const handleNestedReplyDeleted = (
    deletedId: string,
    deletedStatus: CommentStatus,
  ) => {
    setReplies((prev) =>
      prev.map((item) =>
        item.commentId === deletedId
          ? { ...item, status: deletedStatus }
          : item,
      ),
    );
  };

  const handleNestedReplyCreated = (createdReply: CommentItemRes) => {
    setReplies((prev) => [...prev, createdReply]);
    setRepliesCount((prev) => prev + 1);
  };

  return (
    <article
      className={`rounded-xl border border-[#3d3d3d] bg-[#2d2d2d] p-4 transition-colors ${
        isNested ? "bg-[#222222]" : ""
      }`}
    >
      <div className="flex items-start gap-3">
        <Link href={authorHref} aria-label={authorLabel} className="shrink-0">
          {comment.authorAvatarUrl && !avatarError ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={comment.authorAvatarUrl}
              alt={authorLabel}
              onError={() => setAvatarError(true)}
              className="h-8 w-8 rounded-full border border-[#525252] bg-[#1c1c1c] object-cover transition-colors hover:border-[#9bf73c]"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#525252] bg-[#1c1c1c] text-xs font-bold text-[#9bf73c] transition-colors hover:border-[#9bf73c]">
              {authorInitial}
            </div>
          )}
        </Link>

        <div className="min-w-0 flex-1 space-y-2">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={authorHref}
                className="text-xs font-semibold text-[#ececec] transition-colors hover:text-[#9bf73c]"
              >
                {authorLabel}
              </Link>
              {isAuthor && (
                <span className="rounded-full border border-[#9bf73c]/40 bg-[#1c1c1c] px-2 py-0.5 text-[10px] font-medium text-[#9bf73c]">
                  You
                </span>
              )}
              {videoAuthorId && comment.authorId === videoAuthorId && (
                <span className="rounded-full border border-[#525252] bg-[#1c1c1c] px-2 py-0.5 text-[10px] font-medium text-[#d4d4d4]">
                  Creator
                </span>
              )}
              <span className="text-[11px] text-[#8a8a8a]">
                {formatTimestamp(comment.createdAt)}
              </span>
              {isEdited && isVisible && (
                <span className="text-[11px] text-[#8a8a8a]">(edited)</span>
              )}
            </div>
          </div>

          {/* Body or Tombstone or Inline Edit */}
          {!isVisible ? (
            <p
              className={`text-xs italic ${
                comment.status === "HIDDEN_BY_MODERATION"
                  ? "text-[#f7c93c]"
                  : "text-[#8a8a8a]"
              }`}
            >
              {getTombstoneText(comment.status)}
            </p>
          ) : isEditing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2">
              <textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                maxLength={MAX_COMMENT_LENGTH}
                rows={3}
                aria-label="Edit comment"
                className="w-full resize-none rounded-lg border border-[#525252] bg-[#1a1a1a] p-2.5 text-sm text-[#ececec] placeholder-[#8a8a8a] focus:border-[#9bf73c] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8a8a8a]">
                  {editContent.length}/{MAX_COMMENT_LENGTH}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setEditContent(comment.content);
                      setActionError(null);
                    }}
                    disabled={isSavingEdit}
                    className="rounded-lg border border-[#525252] bg-[#1c1c1c] px-3 py-1.5 text-xs font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSavingEdit ||
                      editContent.trim().length === 0 ||
                      editContent.trim().length > MAX_COMMENT_LENGTH
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#9bf73c] px-3 py-1.5 text-xs font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSavingEdit && (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>Save</span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#d4d4d4]">
              {comment.content}
            </p>
          )}

          {/* Error Alert */}
          {actionError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-[#ff5c5c]/40 bg-[#1c1c1c] px-3 py-2 text-xs text-[#ff5c5c]"
            >
              <AlertCircle
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{actionError}</span>
            </div>
          )}

          {/* Action Bar */}
          {isVisible && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleOpenReply}
                aria-label="Reply to comment"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] hover:text-[#9bf73c]"
              >
                <Reply className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reply</span>
              </button>

              {canEdit && !isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setEditContent(comment.content);
                    setIsEditing(true);
                    setActionError(null);
                  }}
                  aria-label="Edit comment"
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] hover:text-[#ececec]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}

              {canDelete && !isConfirmingDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setIsConfirmingDelete(true);
                    setActionError(null);
                  }}
                  aria-label="Delete comment"
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] hover:text-[#ff5c5c]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}

              {canDelete && isConfirmingDelete && (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#ff5c5c]/40 bg-[#1c1c1c] px-2 py-1">
                  <span className="text-[11px] text-[#ff5c5c]">Delete?</span>
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={isDeleting}
                    className="inline-flex items-center gap-1 rounded bg-[#ff5c5c] px-2 py-0.5 text-[11px] font-semibold text-[#1c1c1c] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {isDeleting && (
                      <Loader2
                        className="h-3 w-3 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>Confirm</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfirmingDelete(false)}
                    disabled={isDeleting}
                    className="rounded px-1.5 py-0.5 text-[11px] text-[#d4d4d4] hover:bg-[#3d3d3d]"
                  >
                    Cancel
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsReportOpen(true)}
                aria-label="Report comment"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#8a8a8a] transition-colors hover:bg-[#3d3d3d] hover:text-[#f7c93c]"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Report</span>
              </button>

              {user?.userId !== comment.authorId && (
                <div className="inline-flex">
                  <BlockUserButton
                    targetUserId={comment.authorId}
                    targetLabel={authorLabel}
                    variant="menu-item"
                  />
                </div>
              )}
            </div>
          )}

          {/* Inline Reply Form */}
          {isReplying && isVisible && (
            <form
              onSubmit={handleSubmitReply}
              className="mt-2 space-y-2 pt-2 border-t border-[#3d3d3d]"
            >
              <textarea
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                placeholder={`Reply to ${authorLabel}...`}
                maxLength={MAX_COMMENT_LENGTH}
                rows={2}
                aria-label="Write a reply"
                className="w-full resize-none rounded-lg border border-[#525252] bg-[#1a1a1a] p-2.5 text-sm text-[#ececec] placeholder-[#8a8a8a] focus:border-[#9bf73c] focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8a8a8a]">
                  {replyContent.length}/{MAX_COMMENT_LENGTH}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsReplying(false);
                      setReplyContent("");
                    }}
                    disabled={isSubmittingReply}
                    className="rounded-lg border border-[#525252] bg-[#1c1c1c] px-3 py-1.5 text-xs font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSubmittingReply ||
                      replyContent.trim().length === 0 ||
                      replyContent.trim().length > MAX_COMMENT_LENGTH
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#9bf73c] px-3 py-1.5 text-xs font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSubmittingReply ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Reply</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Replies Drawer (Top-level comments only) */}
          {!isNested && comment.parentId === null && repliesCount > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleToggleReplies}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#9bf73c] transition-colors hover:bg-[#1c1c1c]"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    isRepliesOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {isRepliesOpen
                    ? `Hide replies (${repliesCount})`
                    : `View replies (${repliesCount})`}
                </span>
              </button>

              {isRepliesOpen && (
                <div className="mt-3 space-y-2.5 border-l-2 border-[#3d3d3d] pl-4">
                  {isLoadingReplies ? (
                    <div className="flex items-center gap-2 py-2 text-xs text-[#8a8a8a]">
                      <Loader2
                        className="h-4 w-4 animate-spin text-[#9bf73c]"
                        aria-hidden="true"
                      />
                      <span>Loading replies...</span>
                    </div>
                  ) : (
                    replies.map((reply) => (
                      <CommentItem
                        key={reply.commentId}
                        comment={reply}
                        videoId={videoId}
                        videoAuthorId={videoAuthorId}
                        isNested
                        onCommentUpdated={handleNestedReplyUpdated}
                        onCommentDeleted={handleNestedReplyDeleted}
                        onReplyCreated={handleNestedReplyCreated}
                        onBlockedError={onBlockedError}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        targetType="COMMENT"
        targetId={comment.commentId}
        targetLabel={comment.content.slice(0, 60)}
      />
    </article>
  );
}

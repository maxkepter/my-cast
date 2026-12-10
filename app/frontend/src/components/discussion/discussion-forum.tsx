"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, LogIn, MessageSquare, Send } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import {
  getInteractionErrorMessage,
  interactionService,
} from "@/services/interaction.service";
import { CommentItemRes, CommentStatus } from "@/types/interaction";
import { CommentItem } from "./comment-item";

const PAGE_SIZE = 20;
const MAX_COMMENT_LENGTH = 2000;
const BLOCKED_CHANNEL_MESSAGE =
  "You are blocked from interacting with this channel";

export interface DiscussionForumProps {
  videoId: string;
  videoAuthorId?: string;
}

export function DiscussionForum({
  videoId,
  videoAuthorId,
}: DiscussionForumProps) {
  const { user, isAuthenticated } = useAuth();

  const [prevVideoId, setPrevVideoId] = useState(videoId);
  const [comments, setComments] = useState<CommentItemRes[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newComment, setNewComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [blockedBannerMessage, setBlockedBannerMessage] = useState<
    string | null
  >(null);

  if (prevVideoId !== videoId) {
    setPrevVideoId(videoId);
    setComments([]);
    setPage(1);
    setHasMore(false);
    setIsLoading(true);
    setLoadError(null);
    setBlockedBannerMessage(null);
    setSubmitError(null);
  }

  const fetchCommentsPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setLoadError(null);

      try {
        const fetched = await interactionService.viewComments(
          videoId,
          undefined,
          targetPage,
          PAGE_SIZE,
        );
        setComments((prev) => (append ? [...prev, ...fetched] : fetched));
        setHasMore(fetched.length === PAGE_SIZE);
        setPage(targetPage);
      } catch (error: unknown) {
        setLoadError(getInteractionErrorMessage(error));
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [videoId],
  );

  useEffect(() => {
    let active = true;

    interactionService
      .viewComments(videoId, undefined, 1, PAGE_SIZE)
      .then((fetched) => {
        if (!active) return;
        setComments(fetched);
        setHasMore(fetched.length === PAGE_SIZE);
        setPage(1);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(getInteractionErrorMessage(error));
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [videoId]);

  const handleLoadMore = () => {
    if (isLoadingMore || !hasMore) return;
    void fetchCommentsPage(page + 1, true);
  };

  const handleCreateComment = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!isAuthenticated || isSubmitting) return;

    const trimmed = newComment.trim();
    if (!trimmed || trimmed.length > MAX_COMMENT_LENGTH) return;

    setIsSubmitting(true);
    setSubmitError(null);
    setBlockedBannerMessage(null);

    try {
      const created = await interactionService.createComment({
        videoId,
        content: trimmed,
      });
      setComments((prev) => [created, ...prev]);
      setNewComment("");
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 403) {
        setBlockedBannerMessage(BLOCKED_CHANNEL_MESSAGE);
      } else {
        setSubmitError(getInteractionErrorMessage(error));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCommentUpdated = (updated: CommentItemRes) => {
    setComments((prev) =>
      prev.map((item) =>
        item.commentId === updated.commentId ? updated : item,
      ),
    );
  };

  const handleCommentDeleted = (
    commentId: string,
    deletedStatus: CommentStatus,
  ) => {
    setComments((prev) =>
      prev.map((item) =>
        item.commentId === commentId
          ? { ...item, status: deletedStatus }
          : item,
      ),
    );
  };

  const displayName = user?.profile?.displayName || user?.username || "You";
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <section
      aria-label="Discussion and comments"
      className="space-y-5 rounded-2xl border border-[#3d3d3d] bg-[#2d2d2d] p-4 sm:p-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#3d3d3d] pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare
            className="h-4 w-4 text-[#9bf73c]"
            aria-hidden="true"
          />
          <h3 className="text-sm font-semibold text-[#ececec]">
            Discussion ({comments.length})
          </h3>
        </div>
      </div>

      {/* 403 Blocked Channel Banner */}
      {blockedBannerMessage && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#ff5c5c]/50 bg-[#1c1c1c] px-4 py-3 text-sm text-[#ff5c5c]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{blockedBannerMessage}</span>
        </div>
      )}

      {/* Top-Level Comment Composer */}
      {isAuthenticated ? (
        <form onSubmit={handleCreateComment} className="space-y-2.5">
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#525252] bg-[#1c1c1c] text-xs font-bold text-[#9bf73c]">
              {initial}
            </div>
            <div className="flex-1 space-y-2">
              <textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Add a comment..."
                maxLength={MAX_COMMENT_LENGTH}
                rows={3}
                aria-label="Write a comment"
                className="w-full resize-none rounded-xl border border-[#525252] bg-[#1c1c1c] p-3 text-sm text-[#ececec] placeholder-[#8a8a8a] transition-colors focus:border-[#9bf73c] focus:outline-none"
              />
              {submitError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 text-xs text-[#ff5c5c]"
                >
                  <AlertCircle
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{submitError}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[#8a8a8a]">
                  {newComment.length}/{MAX_COMMENT_LENGTH}
                </span>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    newComment.trim().length === 0 ||
                    newComment.trim().length > MAX_COMMENT_LENGTH
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#9bf73c] px-4 py-2 text-xs font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Post comment</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3d3d3d] bg-[#1c1c1c] px-4 py-3">
          <p className="text-xs text-[#8a8a8a]">
            Sign in to join the discussion and post comments.
          </p>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9bf73c] px-3.5 py-1.5 text-xs font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f]"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign in</span>
          </Link>
        </div>
      )}

      {/* Comments List */}
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-[#8a8a8a]">
          <Loader2
            className="h-5 w-5 animate-spin text-[#9bf73c]"
            aria-hidden="true"
          />
          <span>Loading comments...</span>
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ff5c5c]/40 bg-[#1c1c1c] px-4 py-3 text-xs text-[#ff5c5c]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchCommentsPage(1, false)}
            className="rounded-lg border border-[#525252] bg-[#2d2d2d] px-3 py-1 text-xs font-medium text-[#ececec] transition-colors hover:bg-[#3d3d3d]"
          >
            Retry
          </button>
        </div>
      ) : comments.length === 0 ? (
        <p className="py-6 text-center text-xs text-[#8a8a8a]">
          No comments yet. Be the first to share your thoughts.
        </p>
      ) : (
        <div className="space-y-3">
          {comments.map((comment) => (
            <CommentItem
              key={comment.commentId}
              comment={comment}
              videoId={videoId}
              videoAuthorId={videoAuthorId}
              onCommentUpdated={handleCommentUpdated}
              onCommentDeleted={handleCommentDeleted}
              onBlockedError={(message) => setBlockedBannerMessage(message)}
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {hasMore && !isLoading && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="inline-flex items-center gap-2 rounded-xl border border-[#525252] bg-[#1c1c1c] px-4 py-2 text-xs font-medium text-[#ececec] transition-colors hover:border-[#9bf73c] hover:text-[#9bf73c] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isLoadingMore && (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            )}
            <span>Load more</span>
          </button>
        </div>
      )}
    </section>
  );
}

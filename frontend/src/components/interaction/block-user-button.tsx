"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Ban, Loader2, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import {
  getInteractionErrorMessage,
  interactionService,
} from "@/services/interaction.service";
import { BlockStatusRes } from "@/types/interaction";

export interface BlockUserButtonProps {
  targetUserId: string;
  targetLabel?: string;
  initialBlocked?: boolean;
  variant?: "button" | "menu-item";
  onStatusChange?: (status: BlockStatusRes) => void;
}

export function BlockUserButton({
  targetUserId,
  targetLabel,
  initialBlocked = false,
  variant = "button",
  onStatusChange,
}: BlockUserButtonProps) {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const [prevInitialBlocked, setPrevInitialBlocked] = useState(initialBlocked);
  const [isBlocked, setIsBlocked] = useState(initialBlocked);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (prevInitialBlocked !== initialBlocked) {
    setPrevInitialBlocked(initialBlocked);
    setIsBlocked(initialBlocked);
  }

  useEffect(() => {
    if (!isConfirmOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        setIsConfirmOpen(false);
        setErrorMessage(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isConfirmOpen, isSubmitting]);

  if (user?.userId && user.userId === targetUserId) {
    return null;
  }

  const displayLabel = targetLabel || "this user";

  const handleUnblock = async () => {
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const status = await interactionService.unblockUser(targetUserId);
      setIsBlocked(status.isBlocked);
      onStatusChange?.(status);
    } catch (error: unknown) {
      setErrorMessage(getInteractionErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmBlock = async () => {
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const status = await interactionService.blockUser(targetUserId);
      setIsBlocked(status.isBlocked);
      setIsConfirmOpen(false);
      onStatusChange?.(status);
    } catch (error: unknown) {
      setErrorMessage(getInteractionErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTriggerClick = () => {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }

    setErrorMessage(null);
    if (isBlocked) {
      void handleUnblock();
    } else {
      setIsConfirmOpen(true);
    }
  };

  const triggerClasses =
    variant === "menu-item"
      ? `inline-flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          isBlocked
            ? "text-[#9bf73c] hover:bg-[#3d3d3d]"
            : "text-[#d4d4d4] hover:bg-[#3d3d3d] hover:text-[#ff5c5c]"
        }`
      : `inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          isBlocked
            ? "border-[#9bf73c]/50 bg-[#1c1c1c] text-[#9bf73c] hover:bg-[#2d2d2d]"
            : "border-[#525252] bg-[#2d2d2d] text-[#d4d4d4] hover:border-[#ff5c5c]/60 hover:text-[#ff5c5c]"
        }`;

  return (
    <>
      <div className="inline-flex flex-col items-start gap-1.5">
        <button
          type="button"
          onClick={handleTriggerClick}
          disabled={isSubmitting}
          aria-label={
            isBlocked ? `Unblock ${displayLabel}` : `Block ${displayLabel}`
          }
          className={triggerClasses}
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isBlocked ? (
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Ban className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{isBlocked ? "Unblock user" : "Block user"}</span>
        </button>

        {errorMessage && !isConfirmOpen && (
          <p
            role="alert"
            className="flex items-center gap-1.5 text-xs text-[#ff5c5c]"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </p>
        )}
      </div>

      {isConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => {
            if (!isSubmitting) {
              setIsConfirmOpen(false);
              setErrorMessage(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="block-user-dialog-title"
            className="w-full max-w-md rounded-2xl border border-[#525252] bg-[#2d2d2d] p-6 text-[#ececec]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#ff5c5c]/40 bg-[#1c1c1c] text-[#ff5c5c]">
                  <Ban className="h-4 w-4" aria-hidden="true" />
                </div>
                <h2
                  id="block-user-dialog-title"
                  className="text-base font-semibold text-[#ececec]"
                >
                  Block {displayLabel}?
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setIsConfirmOpen(false);
                  setErrorMessage(null);
                }}
                disabled={isSubmitting}
                aria-label="Close block confirmation dialog"
                className="rounded-lg p-1.5 text-[#8a8a8a] transition-colors hover:bg-[#3d3d3d] hover:text-[#ececec] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-[#d4d4d4]">
              Blocking {displayLabel} will prevent them from commenting on your
              videos and interacting with your channel. You can unblock them at
              any time.
            </p>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-[#ff5c5c]/50 bg-[#1c1c1c] px-3.5 py-2.5 text-xs text-[#ff5c5c]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsConfirmOpen(false);
                  setErrorMessage(null);
                }}
                disabled={isSubmitting}
                className="rounded-full border border-[#525252] bg-[#1c1c1c] px-4 py-2 text-sm font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] hover:text-[#ececec] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBlock()}
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 rounded-full bg-[#ff5c5c] px-5 py-2 text-sm font-semibold text-[#1c1c1c] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting && (
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#1c1c1c]"
                    aria-hidden="true"
                  />
                )}
                {isSubmitting ? "Blocking..." : "Block user"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

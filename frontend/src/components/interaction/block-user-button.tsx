"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Ban, Loader2, ShieldCheck } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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

      <ConfirmDialog
        isOpen={isConfirmOpen}
        onClose={() => {
          setIsConfirmOpen(false);
          setErrorMessage(null);
        }}
        onConfirm={handleConfirmBlock}
        title={`Block ${displayLabel}?`}
        description={
          <>
            Blocking {displayLabel} will prevent them from commenting on your
            videos and interacting with your channel. You can unblock them at
            any time.
          </>
        }
        confirmLabel="Block user"
        loadingLabel="Blocking..."
        cancelLabel="Cancel"
        tone="danger"
        isConfirming={isSubmitting}
        error={errorMessage}
        headerIcon={
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#ff5c5c]/40 bg-[#2d2d2d] text-[#ff5c5c]">
            <Ban className="h-4 w-4" aria-hidden="true" />
          </div>
        }
      />
    </>
  );
}

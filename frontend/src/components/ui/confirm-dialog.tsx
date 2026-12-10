"use client";

import React, { ReactNode } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  subtitle?: string;
  description: ReactNode;
  confirmLabel: string;
  loadingLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  isConfirming?: boolean;
  confirmDisabled?: boolean;
  error?: string | null;
  headerIcon?: ReactNode;
  children?: ReactNode;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  subtitle,
  description,
  confirmLabel,
  loadingLabel,
  cancelLabel = "Hủy",
  tone = "danger",
  isConfirming = false,
  confirmDisabled = false,
  error = null,
  headerIcon,
  children,
}: ConfirmDialogProps) {
  const isDanger = tone === "danger";

  const resolvedIcon =
    headerIcon ??
    (isDanger ? (
      <div className="w-9 h-9 rounded-xl bg-[#ff5c5c]/10 text-[#ff5c5c] flex items-center justify-center">
        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
      </div>
    ) : undefined);

  const confirmButtonClass = isDanger
    ? "bg-[#ff5c5c] hover:bg-[#ff5c5c]/85 text-[#1c1c1c]"
    : "bg-[#9bf73c] hover:bg-[#7ad81f] text-[#1c1c1c]";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      headerIcon={resolvedIcon}
      size="md"
      tone={isDanger ? "danger" : "default"}
      role="alertdialog"
      closeDisabled={isConfirming}
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="p-3 bg-[#ff5c5c]/10 border border-[#ff5c5c]/30 rounded-xl text-xs text-[#ff5c5c]"
          >
            {error}
          </div>
        )}

        <div className="text-sm text-[#d4d4d4] leading-relaxed">
          {description}
        </div>

        {children}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#525252]">
          <button
            type="button"
            onClick={onClose}
            disabled={isConfirming}
            className="px-4 py-2 text-xs font-semibold text-[#d4d4d4] hover:text-[#ececec] border border-[#525252] rounded-xl hover:bg-[#3d3d3d] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            disabled={isConfirming || confirmDisabled}
            className={`inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${confirmButtonClass}`}
          >
            {isConfirming && (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>
              {isConfirming ? loadingLabel || confirmLabel : confirmLabel}
            </span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

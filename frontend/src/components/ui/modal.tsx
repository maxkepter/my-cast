"use client";

import React, { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

export type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl";
export type ModalTone = "default" | "danger";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  headerIcon?: ReactNode;
  size?: ModalSize;
  tone?: ModalTone;
  role?: "dialog" | "alertdialog";
  ariaLabel?: string;
  closeDisabled?: boolean;
  hideCloseButton?: boolean;
  children: ReactNode;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
};

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  headerIcon,
  size = "md",
  tone = "default",
  role = "dialog",
  ariaLabel,
  closeDisabled = false,
  hideCloseButton = false,
  children,
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !closeDisabled) {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, closeDisabled, onClose]);

  if (!isOpen) return null;

  const borderClass =
    tone === "danger" ? "border-[#ff5c5c]/40" : "border-[#525252]";

  const handleBackdropClick = () => {
    if (!closeDisabled) {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={handleBackdropClick}
    >
      <div
        role={role}
        aria-modal="true"
        aria-label={ariaLabel || title}
        onClick={(event) => event.stopPropagation()}
        className={`relative w-full ${SIZE_CLASSES[size]} bg-[#2d2d2d] border ${borderClass} rounded-2xl shadow-2xl overflow-hidden text-[#ececec]`}
      >
        {(title || headerIcon || !hideCloseButton) && (
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[#525252] bg-[#1c1c1c]">
            <div className="flex items-center gap-3 min-w-0">
              {headerIcon && <div className="shrink-0">{headerIcon}</div>}
              {(title || subtitle) && (
                <div className="min-w-0">
                  {title && (
                    <h3 className="text-base font-bold text-[#ececec] truncate">
                      {title}
                    </h3>
                  )}
                  {subtitle && (
                    <p className="text-xs text-[#8a8a8a] truncate">
                      {subtitle}
                    </p>
                  )}
                </div>
              )}
            </div>

            {!hideCloseButton && (
              <button
                type="button"
                onClick={onClose}
                disabled={closeDisabled}
                aria-label="Đóng"
                className="text-[#8a8a8a] hover:text-[#ececec] p-1.5 rounded-lg hover:bg-[#3d3d3d] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Flag, Loader2, X } from "lucide-react";
import {
  getInteractionErrorMessage,
  interactionService,
} from "@/services/interaction.service";
import {
  ReportReason,
  ReportSubmissionRes,
  ReportTargetType,
} from "@/types/interaction";

export interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
}

interface ReasonOption {
  value: ReportReason;
  label: string;
  description: string;
}

const REPORT_REASONS: ReasonOption[] = [
  {
    value: "SPAM",
    label: "Spam or misleading",
    description: "Unsolicited promotions, scams, or repetitive content.",
  },
  {
    value: "HARASSMENT",
    label: "Harassment or bullying",
    description: "Targeted abuse, intimidation, or personal attacks.",
  },
  {
    value: "HATE_SPEECH",
    label: "Hate speech",
    description: "Content promoting hatred or discrimination.",
  },
  {
    value: "VIOLENCE",
    label: "Violence or dangerous content",
    description: "Graphic violence, threats, or harmful acts.",
  },
  {
    value: "COPYRIGHT",
    label: "Copyright infringement",
    description: "Unauthorized use of protected intellectual property.",
  },
  {
    value: "OTHER",
    label: "Other",
    description: "Another issue not listed above.",
  },
];

const MAX_DESCRIPTION_LENGTH = 1000;

export function ReportModal({
  isOpen,
  onClose,
  targetType,
  targetId,
  targetLabel,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>("SPAM");
  const [description, setDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [submittedReport, setSubmittedReport] =
    useState<ReportSubmissionRes | null>(null);

  const targetKey = `${targetType}:${targetId}`;
  const [prevKey, setPrevKey] = useState(targetKey);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  if (prevKey !== targetKey || (!prevOpen && isOpen)) {
    setPrevKey(targetKey);
    setPrevOpen(isOpen);
    setReason("SPAM");
    setDescription("");
    setErrorMessage(null);
    setIsRateLimited(false);
    setSubmittedReport(null);
  } else if (prevOpen !== isOpen) {
    setPrevOpen(isOpen);
  }

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setIsRateLimited(false);

    const trimmedDescription = description.trim();

    try {
      const result = await interactionService.submitReport({
        targetType,
        targetId,
        reason,
        description:
          trimmedDescription.length > 0 ? trimmedDescription : undefined,
      });
      setSubmittedReport(result);
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      setIsRateLimited(status === 429);
      setErrorMessage(getInteractionErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const targetTypeLabel = targetType === "VIDEO" ? "video" : "comment";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={() => {
        if (!isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-modal-title"
        className="w-full max-w-lg rounded-2xl border border-[#525252] bg-[#2d2d2d] p-6 text-[#ececec]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-[#3d3d3d] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#1c1c1c] border border-[#3d3d3d] text-[#9bf73c]">
              <Flag className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="report-modal-title"
                className="text-base font-semibold text-[#ececec]"
              >
                Report {targetTypeLabel}
              </h2>
              {targetLabel && (
                <p className="mt-0.5 line-clamp-1 text-xs text-[#8a8a8a]">
                  {targetLabel}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close report dialog"
            className="rounded-lg p-1.5 text-[#8a8a8a] transition-colors hover:bg-[#3d3d3d] hover:text-[#ececec] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {submittedReport ? (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#9bf73c]/40 bg-[#1c1c1c] p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#9bf73c]"
                  aria-hidden="true"
                />
                <div className="space-y-1.5 text-sm">
                  <p className="font-semibold text-[#ececec]">
                    Report submitted
                  </p>
                  <p className="text-[#d4d4d4]">
                    Thank you for helping keep MyCast safe. Our moderation team
                    will review this {targetTypeLabel}.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-[#8a8a8a]">
                    <span>
                      Report ID:{" "}
                      <span className="font-mono text-[#ececec]">
                        {submittedReport.reportId}
                      </span>
                    </span>
                    <span>
                      Status:{" "}
                      <span className="font-medium text-[#9bf73c]">
                        {submittedReport.status}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full bg-[#9bf73c] px-5 py-2 text-sm font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#ff5c5c]/50 bg-[#1c1c1c] px-3.5 py-3 text-sm text-[#ff5c5c]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-medium">
                    {isRateLimited
                      ? "Report limit reached"
                      : "Could not submit report"}
                  </p>
                  <p className="mt-0.5 text-xs text-[#ff5c5c]/90">
                    {errorMessage}
                  </p>
                </div>
              </div>
            )}

            <fieldset disabled={isSubmitting} className="space-y-2">
              <legend className="mb-1.5 text-xs font-medium uppercase tracking-wider text-[#8a8a8a]">
                Select a reason
              </legend>
              <div className="grid gap-2">
                {REPORT_REASONS.map((item) => {
                  const isSelected = reason === item.value;
                  return (
                    <label
                      key={item.value}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                        isSelected
                          ? "border-[#9bf73c] bg-[#1c1c1c]"
                          : "border-[#3d3d3d] bg-[#222222] hover:border-[#525252]"
                      } ${isSubmitting ? "cursor-not-allowed opacity-60" : ""}`}
                    >
                      <input
                        type="radio"
                        name="report-reason"
                        value={item.value}
                        checked={isSelected}
                        onChange={() => setReason(item.value)}
                        className="mt-1 h-4 w-4 accent-[#9bf73c]"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#ececec]">
                          {item.label}
                        </div>
                        <div className="text-xs text-[#8a8a8a]">
                          {item.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="report-description"
                  className="text-xs font-medium uppercase tracking-wider text-[#8a8a8a]"
                >
                  Additional details (optional)
                </label>
                <span className="text-xs text-[#8a8a8a]">
                  {description.length}/{MAX_DESCRIPTION_LENGTH}
                </span>
              </div>
              <textarea
                id="report-description"
                rows={3}
                maxLength={MAX_DESCRIPTION_LENGTH}
                disabled={isSubmitting}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Provide any context that helps our moderation team..."
                className="w-full resize-none rounded-xl border border-[#3d3d3d] bg-[#1c1c1c] px-3.5 py-2.5 text-sm text-[#ececec] placeholder:text-[#8a8a8a] focus:border-[#9bf73c] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="rounded-full border border-[#525252] bg-[#1c1c1c] px-4 py-2 text-sm font-medium text-[#d4d4d4] transition-colors hover:bg-[#3d3d3d] hover:text-[#ececec] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 rounded-full bg-[#9bf73c] px-5 py-2 text-sm font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting && (
                  <Loader2
                    className="h-4 w-4 animate-spin text-[#1c1c1c]"
                    aria-hidden="true"
                  />
                )}
                {isSubmitting ? "Submitting..." : "Submit report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

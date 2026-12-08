"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Save,
  User,
} from "lucide-react";
import {
  channelService,
  getChannelErrorMessage,
} from "@/services/channel.service";
import { ChannelDetailRes, UpdateChannelReq } from "@/types/channel";

export interface ChannelCustomizeFormProps {
  initialChannel?: ChannelDetailRes | null;
  onSaved?: (channel: ChannelDetailRes) => void;
  className?: string;
}

interface FormValues {
  name: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  youtube: string;
  twitter: string;
  facebook: string;
  website: string;
}

interface FormErrors {
  name?: string;
  bio?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  youtube?: string;
  twitter?: string;
  facebook?: string;
  website?: string;
}

const EMPTY_VALUES: FormValues = {
  name: "",
  bio: "",
  avatarUrl: "",
  bannerUrl: "",
  youtube: "",
  twitter: "",
  facebook: "",
  website: "",
};

function toFormValues(channel: ChannelDetailRes): FormValues {
  return {
    name: channel.name ?? "",
    bio: channel.bio ?? "",
    avatarUrl: channel.avatarUrl ?? "",
    bannerUrl: channel.bannerUrl ?? "",
    youtube: channel.socialLinks?.youtube ?? "",
    twitter: channel.socialLinks?.twitter ?? "",
    facebook: channel.socialLinks?.facebook ?? "",
    website: channel.socialLinks?.website ?? "",
  };
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function validateForm(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  const trimmedName = values.name.trim();

  if (trimmedName.length < 3 || trimmedName.length > 50) {
    errors.name = "Tên kênh phải có từ 3 đến 50 ký tự.";
  }

  if (values.bio.length > 1000) {
    errors.bio = "Mô tả kênh không được vượt quá 1000 ký tự.";
  }

  const urlFields: Array<{ key: keyof FormErrors; label: string }> = [
    { key: "avatarUrl", label: "Ảnh đại diện" },
    { key: "bannerUrl", label: "Ảnh bìa" },
    { key: "youtube", label: "Liên kết YouTube" },
    { key: "twitter", label: "Liên kết X / Twitter" },
    { key: "facebook", label: "Liên kết Facebook" },
    { key: "website", label: "Website" },
  ];

  for (const field of urlFields) {
    const raw = values[field.key].trim();
    if (raw.length > 0 && !isValidHttpUrl(raw)) {
      errors[field.key] =
        `${field.label} phải là URL hợp lệ (http:// hoặc https://).`;
    }
  }

  return errors;
}

/**
 * Creator Studio channel customization form aligned with MyCast DESIGN.md.
 */
export function ChannelCustomizeForm({
  initialChannel = null,
  onSaved,
  className = "",
}: ChannelCustomizeFormProps) {
  const [prevInitialChannel, setPrevInitialChannel] =
    useState<ChannelDetailRes | null>(initialChannel);
  const [channel, setChannel] = useState<ChannelDetailRes | null>(
    initialChannel,
  );
  const [values, setValues] = useState<FormValues>(
    initialChannel ? toFormValues(initialChannel) : EMPTY_VALUES,
  );
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [isLoading, setIsLoading] = useState(!initialChannel);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (prevInitialChannel !== initialChannel) {
    setPrevInitialChannel(initialChannel);
    if (initialChannel) {
      setChannel(initialChannel);
      setValues(toFormValues(initialChannel));
      setIsLoading(false);
      setLoadError(null);
    }
  }

  useEffect(() => {
    if (initialChannel) {
      return;
    }

    let isMounted = true;

    const loadMyChannel = async () => {
      try {
        const fetched = await channelService.getMyChannel();
        if (!isMounted) return;
        setChannel(fetched);
        setValues(toFormValues(fetched));
      } catch (error: unknown) {
        if (!isMounted) return;
        setLoadError(getChannelErrorMessage(error));
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadMyChannel();
    return () => {
      isMounted = false;
    };
  }, [initialChannel]);

  const handleFieldChange = (field: keyof FormValues, nextValue: string) => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (apiError) setApiError(null);
    if (successMessage) setSuccessMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!channel || isSaving) return;

    const validationErrors = validateForm(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setSuccessMessage(null);
      return;
    }

    setIsSaving(true);
    setApiError(null);
    setSuccessMessage(null);

    const socialLinks: Record<string, string> = {};
    if (values.youtube.trim()) socialLinks.youtube = values.youtube.trim();
    if (values.twitter.trim()) socialLinks.twitter = values.twitter.trim();
    if (values.facebook.trim()) socialLinks.facebook = values.facebook.trim();
    if (values.website.trim()) socialLinks.website = values.website.trim();

    const payload: UpdateChannelReq = {
      name: values.name.trim(),
      bio: values.bio.trim(),
      avatarUrl: values.avatarUrl.trim(),
      bannerUrl: values.bannerUrl.trim(),
      socialLinks,
    };

    try {
      const updated = await channelService.updateChannel(
        channel.channelId,
        payload,
      );
      setChannel(updated);
      setValues(toFormValues(updated));
      setSuccessMessage("Đã lưu thay đổi kênh thành công.");
      onSaved?.(updated);
    } catch (error: unknown) {
      setApiError(getChannelErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[#525252] bg-[#2d2d2d] p-8 text-[#d4d4d4]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#9bf73c]" />
        <span>Đang tải thông tin kênh...</span>
      </div>
    );
  }

  if (loadError || !channel) {
    return (
      <div
        role="alert"
        className="flex items-center gap-3 rounded-2xl border border-[#ff5c5c]/50 bg-[#2d2d2d] p-6 text-sm text-[#ff5c5c]"
      >
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>{loadError ?? "Không thể tải thông tin kênh của bạn."}</span>
      </div>
    );
  }

  const inputBaseClass =
    "w-full rounded-lg border border-[#525252] bg-[#3d3d3d] px-3.5 py-2.5 text-sm text-[#ececec] placeholder-[#8a8a8a] transition-colors focus:border-[#9bf73c] focus:outline-none";

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className={`space-y-6 rounded-2xl border border-[#525252] bg-[#2d2d2d] p-6 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3d3d3d] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[#ececec]">
            Tùy chỉnh kênh
          </h2>
          <p className="text-sm text-[#8a8a8a]">
            Handle: <span className="text-[#d4d4d4]">{channel.handle}</span>
          </p>
        </div>
      </div>

      {apiError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[#ff5c5c]/50 bg-[#1c1c1c] px-4 py-3 text-sm text-[#ff5c5c]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-[#9bf73c]/50 bg-[#1c1c1c] px-4 py-3 text-sm text-[#9bf73c]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      <div className="space-y-4">
        <div>
          <label
            htmlFor="channel-name"
            className="mb-1.5 flex items-center gap-2 text-sm font-medium text-[#ececec]"
          >
            <User className="h-4 w-4 text-[#9bf73c]" />
            <span>Tên kênh</span>
          </label>
          <input
            id="channel-name"
            type="text"
            value={values.name}
            onChange={(e) => handleFieldChange("name", e.target.value)}
            placeholder="Nhập tên kênh (3–50 ký tự)"
            maxLength={50}
            className={inputBaseClass}
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs text-[#ff5c5c]">{fieldErrors.name}</p>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="channel-bio"
              className="text-sm font-medium text-[#ececec]"
            >
              Mô tả kênh
            </label>
            <span className="text-xs text-[#8a8a8a]">
              {values.bio.length}/1000
            </span>
          </div>
          <textarea
            id="channel-bio"
            rows={4}
            value={values.bio}
            onChange={(e) => handleFieldChange("bio", e.target.value)}
            placeholder="Giới thiệu ngắn gọn về nội dung kênh của bạn..."
            maxLength={1000}
            className={inputBaseClass}
          />
          {fieldErrors.bio && (
            <p className="mt-1 text-xs text-[#ff5c5c]">{fieldErrors.bio}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="channel-avatar-url"
              className="mb-1.5 flex items-center gap-2 text-sm font-medium text-[#ececec]"
            >
              <ImageIcon className="h-4 w-4 text-[#9bf73c]" />
              <span>URL ảnh đại diện</span>
            </label>
            <input
              id="channel-avatar-url"
              type="url"
              value={values.avatarUrl}
              onChange={(e) => handleFieldChange("avatarUrl", e.target.value)}
              placeholder="https://..."
              className={inputBaseClass}
            />
            {fieldErrors.avatarUrl && (
              <p className="mt-1 text-xs text-[#ff5c5c]">
                {fieldErrors.avatarUrl}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="channel-banner-url"
              className="mb-1.5 flex items-center gap-2 text-sm font-medium text-[#ececec]"
            >
              <ImageIcon className="h-4 w-4 text-[#9bf73c]" />
              <span>URL ảnh bìa</span>
            </label>
            <input
              id="channel-banner-url"
              type="url"
              value={values.bannerUrl}
              onChange={(e) => handleFieldChange("bannerUrl", e.target.value)}
              placeholder="https://..."
              className={inputBaseClass}
            />
            {fieldErrors.bannerUrl && (
              <p className="mt-1 text-xs text-[#ff5c5c]">
                {fieldErrors.bannerUrl}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-3 border-t border-[#3d3d3d] pt-4">
          <div className="flex items-center gap-2 text-sm font-medium text-[#ececec]">
            <Globe className="h-4 w-4 text-[#9bf73c]" />
            <span>Liên kết mạng xã hội</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="social-youtube"
                className="mb-1 block text-xs text-[#d4d4d4]"
              >
                YouTube
              </label>
              <input
                id="social-youtube"
                type="url"
                value={values.youtube}
                onChange={(e) => handleFieldChange("youtube", e.target.value)}
                placeholder="https://youtube.com/@..."
                className={inputBaseClass}
              />
              {fieldErrors.youtube && (
                <p className="mt-1 text-xs text-[#ff5c5c]">
                  {fieldErrors.youtube}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="social-twitter"
                className="mb-1 block text-xs text-[#d4d4d4]"
              >
                X / Twitter
              </label>
              <input
                id="social-twitter"
                type="url"
                value={values.twitter}
                onChange={(e) => handleFieldChange("twitter", e.target.value)}
                placeholder="https://x.com/..."
                className={inputBaseClass}
              />
              {fieldErrors.twitter && (
                <p className="mt-1 text-xs text-[#ff5c5c]">
                  {fieldErrors.twitter}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="social-facebook"
                className="mb-1 block text-xs text-[#d4d4d4]"
              >
                Facebook
              </label>
              <input
                id="social-facebook"
                type="url"
                value={values.facebook}
                onChange={(e) => handleFieldChange("facebook", e.target.value)}
                placeholder="https://facebook.com/..."
                className={inputBaseClass}
              />
              {fieldErrors.facebook && (
                <p className="mt-1 text-xs text-[#ff5c5c]">
                  {fieldErrors.facebook}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="social-website"
                className="mb-1 block text-xs text-[#d4d4d4]"
              >
                Website
              </label>
              <input
                id="social-website"
                type="url"
                value={values.website}
                onChange={(e) => handleFieldChange("website", e.target.value)}
                placeholder="https://..."
                className={inputBaseClass}
              />
              {fieldErrors.website && (
                <p className="mt-1 text-xs text-[#ff5c5c]">
                  {fieldErrors.website}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end border-t border-[#3d3d3d] pt-4">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#9bf73c] px-5 py-2.5 text-sm font-semibold text-[#1c1c1c] transition-colors hover:bg-[#7ad81f] active:bg-[#5aa616] focus:outline-none focus:ring-2 focus:ring-[#9bf73c]/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{isSaving ? "Đang lưu..." : "Lưu thay đổi"}</span>
        </button>
      </div>
    </form>
  );
}

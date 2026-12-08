"use client";

import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { StorageQuotaUnit } from "@/types/storage-admin";

export interface StorageNodeQuotaFieldsProps {
  quotaValue: number;
  onQuotaValueChange: (value: number) => void;
  quotaUnit: StorageQuotaUnit;
  onQuotaUnitChange: (unit: StorageQuotaUnit) => void;
  isActive: boolean;
  onIsActiveChange: (active: boolean) => void;
  quotaLabel?: string;
  activeLabel?: string;
}

export function StorageNodeQuotaFields({
  quotaValue,
  onQuotaValueChange,
  quotaUnit,
  onQuotaUnitChange,
  isActive,
  onIsActiveChange,
  quotaLabel = "Hạn mức Quota",
  activeLabel = "Kích hoạt ngay khi tạo",
}: StorageNodeQuotaFieldsProps) {
  return (
    <>
      {/* Quota Value & Unit */}
      <div>
        <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
          {quotaLabel} <span className="text-[#ff5c5c]">*</span>
        </label>
        <div className="flex gap-2">
          <input
            type="number"
            min="1"
            required
            value={quotaValue}
            onChange={(e) => onQuotaValueChange(Number(e.target.value))}
            className="flex-1 px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm text-[#ececec] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
          />
          <select
            value={quotaUnit}
            onChange={(e) =>
              onQuotaUnitChange(e.target.value as StorageQuotaUnit)
            }
            className="w-24 px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm text-[#ececec] focus:outline-none focus:border-[#9bf73c]"
          >
            <option value="GB">GB</option>
            <option value="TB">TB</option>
          </select>
        </div>
      </div>

      {/* Active Toggle */}
      <div className="flex flex-col justify-end">
        <label className="flex items-center gap-3 cursor-pointer py-2">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => onIsActiveChange(e.target.checked)}
            className="sr-only"
          />
          <div
            className={`w-9 h-5 rounded-full transition-colors relative ${
              isActive ? "bg-[#9bf73c]" : "bg-[#525252]"
            }`}
          >
            <div
              className={`w-4 h-4 rounded-full bg-[#1c1c1c] absolute top-0.5 transition-transform ${
                isActive ? "left-4" : "left-0.5"
              }`}
            />
          </div>
          <span className="text-xs font-medium text-[#ececec]">
            {activeLabel}
          </span>
        </label>
      </div>
    </>
  );
}

export interface StorageNodeS3FieldsProps {
  sectionTitle: string;
  required?: boolean;
  endpoint: string;
  onEndpointChange: (value: string) => void;
  endpointPlaceholder?: string;
  bucket: string;
  onBucketChange: (value: string) => void;
  bucketPlaceholder?: string;
  region: string;
  onRegionChange: (value: string) => void;
  regionPlaceholder?: string;
  accessKeyId: string;
  onAccessKeyIdChange: (value: string) => void;
  accessKeyLabel?: string;
  accessKeyPlaceholder?: string;
  secretAccessKey: string;
  onSecretAccessKeyChange: (value: string) => void;
  secretAccessKeyLabel?: string;
  secretAccessKeyPlaceholder?: string;
  forcePathStyle: boolean;
  onForcePathStyleChange: (checked: boolean) => void;
  forcePathStyleHint?: string;
}

export function StorageNodeS3Fields({
  sectionTitle,
  required = false,
  endpoint,
  onEndpointChange,
  endpointPlaceholder,
  bucket,
  onBucketChange,
  bucketPlaceholder,
  region,
  onRegionChange,
  regionPlaceholder,
  accessKeyId,
  onAccessKeyIdChange,
  accessKeyLabel = "Access Key ID",
  accessKeyPlaceholder,
  secretAccessKey,
  onSecretAccessKeyChange,
  secretAccessKeyLabel = "Secret Access Key",
  secretAccessKeyPlaceholder,
  forcePathStyle,
  onForcePathStyleChange,
  forcePathStyleHint = "(Bật cho MinIO / Local S3, Tắt cho AWS S3 tiêu chuẩn)",
}: StorageNodeS3FieldsProps) {
  const [showSecret, setShowSecret] = useState(false);

  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-[#9bf73c] mb-3 flex items-center gap-1.5">
        <span>{sectionTitle}</span>
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Endpoint */}
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
            S3 Endpoint URL{" "}
            {required && <span className="text-[#ff5c5c]">*</span>}
          </label>
          <input
            type="text"
            required={required}
            value={endpoint}
            onChange={(e) => onEndpointChange(e.target.value)}
            placeholder={endpointPlaceholder}
            className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm font-mono text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
          />
        </div>

        {/* Bucket */}
        <div>
          <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
            Tên Bucket {required && <span className="text-[#ff5c5c]">*</span>}
          </label>
          <input
            type="text"
            required={required}
            value={bucket}
            onChange={(e) => onBucketChange(e.target.value)}
            placeholder={bucketPlaceholder}
            className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
          />
        </div>

        {/* Region */}
        <div>
          <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
            Region Mã Vùng
          </label>
          <input
            type="text"
            value={region}
            onChange={(e) => onRegionChange(e.target.value)}
            placeholder={regionPlaceholder}
            className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
          />
        </div>

        {/* Access Key ID */}
        <div>
          <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
            {accessKeyLabel}{" "}
            {required && <span className="text-[#ff5c5c]">*</span>}
          </label>
          <input
            type="text"
            required={required}
            value={accessKeyId}
            onChange={(e) => onAccessKeyIdChange(e.target.value)}
            placeholder={accessKeyPlaceholder}
            className="w-full px-3 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm font-mono text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
          />
        </div>

        {/* Secret Access Key */}
        <div>
          <label className="block text-xs font-medium text-[#d4d4d4] mb-1">
            {secretAccessKeyLabel}{" "}
            {required && <span className="text-[#ff5c5c]">*</span>}
          </label>
          <div className="relative">
            <input
              type={showSecret ? "text" : "password"}
              required={required}
              value={secretAccessKey}
              onChange={(e) => onSecretAccessKeyChange(e.target.value)}
              placeholder={secretAccessKeyPlaceholder}
              className="w-full pl-3 pr-10 py-2 bg-[#3d3d3d] border border-[#525252] rounded-lg text-sm font-mono text-[#ececec] placeholder-[#8a8a8a] focus:outline-none focus:border-[#9bf73c] focus:ring-1 focus:ring-[#9bf73c]"
            />
            <button
              type="button"
              onClick={() => setShowSecret((prev) => !prev)}
              aria-label={showSecret ? "Ẩn khóa bí mật" : "Hiện khóa bí mật"}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#8a8a8a] hover:text-[#ececec] cursor-pointer"
            >
              {showSecret ? (
                <EyeOff className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Eye className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Force Path Style Toggle */}
        <div className="sm:col-span-2">
          <label className="flex items-center gap-3 cursor-pointer py-1">
            <input
              type="checkbox"
              checked={forcePathStyle}
              onChange={(e) => onForcePathStyleChange(e.target.checked)}
              className="sr-only"
            />
            <div
              className={`w-9 h-5 rounded-full transition-colors relative ${
                forcePathStyle ? "bg-[#9bf73c]" : "bg-[#525252]"
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-[#1c1c1c] absolute top-0.5 transition-transform ${
                  forcePathStyle ? "left-4" : "left-0.5"
                }`}
              />
            </div>
            <div className="text-xs">
              <span className="font-medium text-[#ececec]">
                Force Path Style
              </span>
              <span className="text-[#8a8a8a] ml-1.5">
                {forcePathStyleHint}
              </span>
            </div>
          </label>
        </div>
      </div>
    </div>
  );
}

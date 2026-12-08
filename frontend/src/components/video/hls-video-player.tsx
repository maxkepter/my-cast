"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import {
  AlertCircle,
  Check,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { tokenService } from "@/lib/token";
import { videoService } from "@/services/video.service";
import { StoryboardCue } from "@/types/video";

export interface HlsVideoPlayerProps {
  src: string;
  poster?: string;
  storyboardVttUrl?: string;
  autoPlay?: boolean;
  className?: string;
  onEnded?: () => void;
  onError?: (message: string) => void;
}

interface QualityOption {
  index: number;
  label: string;
  height: number;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function HlsVideoPlayer(props: HlsVideoPlayerProps) {
  const [reloadNonce, setReloadNonce] = useState(0);
  const resolvedSrc = useMemo(
    () => videoService.resolveMediaUrl(props.src),
    [props.src],
  );

  return (
    <HlsVideoPlayerInner
      key={`${resolvedSrc}-${reloadNonce}`}
      {...props}
      resolvedSrc={resolvedSrc}
      onRetry={() => setReloadNonce((n) => n + 1)}
    />
  );
}

interface HlsVideoPlayerInnerProps extends HlsVideoPlayerProps {
  resolvedSrc: string;
  onRetry: () => void;
}

function HlsVideoPlayerInner({
  resolvedSrc,
  poster,
  storyboardVttUrl,
  autoPlay = false,
  className = "",
  onEnded,
  onError,
  onRetry,
}: HlsVideoPlayerInnerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const scrubRef = useRef<HTMLDivElement | null>(null);

  const [levels, setLevels] = useState<QualityOption[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeAutoLevel, setActiveAutoLevel] = useState<number>(-1);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);

  const [cueState, setCueState] = useState<{
    url: string;
    cues: StoryboardCue[];
  }>({ url: "", cues: [] });
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [hoverInfo, setHoverInfo] = useState<{
    time: number;
    leftPx: number;
    cue: StoryboardCue | null;
  } | null>(null);

  const resolvedPoster = useMemo(
    () => videoService.resolveMediaUrl(poster),
    [poster],
  );

  const cues = useMemo(() => {
    if (!storyboardVttUrl || cueState.url !== storyboardVttUrl) {
      return [];
    }
    return cueState.cues;
  }, [storyboardVttUrl, cueState]);

  // Load WebVTT storyboard cues
  useEffect(() => {
    if (!storyboardVttUrl) return;
    let active = true;
    videoService.fetchStoryboardCues(storyboardVttUrl).then((parsed) => {
      if (active) {
        setCueState({ url: storyboardVttUrl, cues: parsed });
      }
    });
    return () => {
      active = false;
    };
  }, [storyboardVttUrl]);

  // Initialize playback engine (hls.js -> Safari native HLS -> MP4 fallback)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !resolvedSrc) return;

    const isHlsSource =
      resolvedSrc.includes(".m3u8") || resolvedSrc.includes("/hls/");
    const apiBase =
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

    if (isHlsSource && Hls.isSupported()) {
      let networkRetries = 0;
      let mediaRetries = 0;

      const hls = new Hls({
        enableWorker: true,
        xhrSetup: (xhr, targetUrl) => {
          if (typeof window === "undefined") return;
          try {
            const reqOrigin = new URL(targetUrl, window.location.origin).origin;
            const apiOrigin = new URL(apiBase, window.location.origin).origin;
            const accessToken = tokenService.getAccessToken();
            // Origin-Gated Bearer: NEVER send Authorization to S3 publicUrl
            if (reqOrigin === apiOrigin && accessToken) {
              xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
            }
          } catch {
            // Ignore malformed URLs safely without attaching credentials
          }
        },
      });

      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        setIsBuffering(false);
        const mapped: QualityOption[] = data.levels
          .map((lvl, index) => ({
            index,
            height: lvl.height || 0,
            label: lvl.height ? `${lvl.height}p` : `Chất lượng ${index + 1}`,
          }))
          .sort((a, b) => b.height - a.height);
        setLevels(mapped);
        hls.currentLevel = -1;
        setSelectedLevel(-1);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        setActiveAutoLevel(data.level);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        const statusCode = data.response?.code;
        if (statusCode === 403 || statusCode === 404) {
          const msg =
            statusCode === 403
              ? "Bạn không có quyền phát luồng video này."
              : "Không tìm thấy luồng phát video.";
          setFatalError(msg);
          setIsBuffering(false);
          onError?.(msg);
          hls.destroy();
          hlsRef.current = null;
          return;
        }

        if (
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          networkRetries < 1
        ) {
          networkRetries += 1;
          hls.startLoad();
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
          mediaRetries += 1;
          hls.recoverMediaError();
          return;
        }

        const fallbackMsg = "Không thể phát luồng HLS. Vui lòng thử lại.";
        setFatalError(fallbackMsg);
        setIsBuffering(false);
        onError?.(fallbackMsg);
        hls.destroy();
        hlsRef.current = null;
      });

      hls.loadSource(resolvedSrc);
      hls.attachMedia(video);

      if (autoPlay) {
        video.play().catch(() => {
          // Ignore browser autoplay block
        });
      }

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    // Safari native HLS or MP4 fallback
    video.src = resolvedSrc;
    if (autoPlay) {
      video.play().catch(() => {
        // Ignore browser autoplay block
      });
    }

    return () => {
      video.removeAttribute("src");
      video.load();
    };
  }, [resolvedSrc, autoPlay, onError]);

  const handleSelectQuality = (levelIndex: number) => {
    setSelectedLevel(levelIndex);
    setQualityMenuOpen(false);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleScrubMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = scrubRef.current;
    if (!bar || duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const clampedX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = rect.width > 0 ? clampedX / rect.width : 0;
    const hoverTime = ratio * duration;
    const matchedCue =
      cues.find(
        (c) => hoverTime >= c.startSeconds && hoverTime <= c.endSeconds,
      ) ?? null;

    setHoverInfo({
      time: hoverTime,
      leftPx: clampedX,
      cue: matchedCue,
    });
  };

  const handleScrubSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    const bar = scrubRef.current;
    const video = videoRef.current;
    if (!bar || !video || duration <= 0) return;
    const rect = bar.getBoundingClientRect();
    const clampedX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const ratio = rect.width > 0 ? clampedX / rect.width : 0;
    video.currentTime = ratio * duration;
  };

  const progressPct =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  const currentQualityLabel = useMemo(() => {
    if (selectedLevel === -1) {
      const autoLvl = levels.find((l) => l.index === activeAutoLevel);
      return autoLvl ? `Auto (${autoLvl.label})` : "Auto";
    }
    return levels.find((l) => l.index === selectedLevel)?.label ?? "Auto";
  }, [selectedLevel, activeAutoLevel, levels]);

  return (
    <div
      className={`relative w-full aspect-video rounded-2xl overflow-hidden bg-[#141414] border border-[#525252] group ${className}`}
    >
      <video
        ref={videoRef}
        controls
        playsInline
        poster={resolvedPoster || undefined}
        className="w-full h-full object-contain bg-black"
        onEnded={onEnded}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
      />

      {/* Buffering indicator */}
      {isBuffering && !fatalError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
          <Loader2 className="w-8 h-8 text-[#9bf73c] animate-spin" />
        </div>
      )}

      {/* Quality selector (HLS.js ABR + manual level lock) */}
      {levels.length > 0 && !fatalError && (
        <div className="absolute top-3 right-3 z-20">
          <button
            type="button"
            onClick={() => setQualityMenuOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#141414]/85 hover:bg-[#2d2d2d] border border-[#525252] text-xs font-semibold text-[#ececec] backdrop-blur-xs transition-colors cursor-pointer"
            aria-label="Chọn độ phân giải"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#9bf73c]" />
            <span>{currentQualityLabel}</span>
          </button>

          {qualityMenuOpen && (
            <div className="mt-1.5 w-40 rounded-xl bg-[#2d2d2d] border border-[#525252] py-1 shadow-xl overflow-hidden">
              <button
                type="button"
                onClick={() => handleSelectQuality(-1)}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  selectedLevel === -1
                    ? "bg-[#9bf73c] text-[#1c1c1c]"
                    : "text-[#ececec] hover:bg-[#3d3d3d]"
                }`}
              >
                <span>Auto (ABR)</span>
                {selectedLevel === -1 && <Check className="w-3.5 h-3.5" />}
              </button>
              {levels.map((lvl) => (
                <button
                  key={lvl.index}
                  type="button"
                  onClick={() => handleSelectQuality(lvl.index)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    selectedLevel === lvl.index
                      ? "bg-[#9bf73c] text-[#1c1c1c]"
                      : "text-[#ececec] hover:bg-[#3d3d3d]"
                  }`}
                >
                  <span>{lvl.label}</span>
                  {selectedLevel === lvl.index && (
                    <Check className="w-3.5 h-3.5" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Storyboard #xywh hover scrub bar */}
      {cues.length > 0 && duration > 0 && !fatalError && (
        <div className="absolute inset-x-3 bottom-12 z-20 opacity-0 group-hover:opacity-100 transition-opacity">
          {hoverInfo && (
            <div
              className="pointer-events-none absolute bottom-5 -translate-x-1/2 flex flex-col items-center gap-1"
              style={{
                left: `${Math.max(80, hoverInfo.leftPx)}px`,
              }}
            >
              {hoverInfo.cue && (
                <div
                  className="rounded-xl border border-[#525252] bg-[#141414] shadow-xl overflow-hidden"
                  style={{
                    width: `${hoverInfo.cue.w}px`,
                    height: `${hoverInfo.cue.h}px`,
                    backgroundImage: `url(${hoverInfo.cue.imageUrl})`,
                    backgroundPosition: `-${hoverInfo.cue.x}px -${hoverInfo.cue.y}px`,
                    backgroundRepeat: "no-repeat",
                  }}
                />
              )}
              <span className="px-2 py-0.5 rounded-full bg-[#141414]/90 border border-[#525252] text-[11px] font-mono text-[#9bf73c]">
                {formatTime(hoverInfo.time)}
              </span>
            </div>
          )}

          <div
            ref={scrubRef}
            onMouseMove={handleScrubMove}
            onMouseLeave={() => setHoverInfo(null)}
            onClick={handleScrubSeek}
            role="slider"
            aria-label="Thanh tua xem trước Storyboard"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
            className="h-2 w-full rounded-full bg-[#2d2d2d]/90 border border-[#525252] cursor-pointer overflow-hidden"
          >
            <div
              className="h-full bg-[#9bf73c] transition-[width] duration-75"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Fatal error state */}
      {fatalError && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#141414]/95 p-6 text-center">
          <AlertCircle className="w-10 h-10 text-[#ff5c5c]" />
          <p className="text-sm font-semibold text-[#ececec] max-w-md">
            {fatalError}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-[#9bf73c] text-[#1c1c1c] text-xs font-bold hover:bg-[#7ad81f] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Thử lại</span>
          </button>
        </div>
      )}
    </div>
  );
}

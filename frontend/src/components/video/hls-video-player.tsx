"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Hls from "hls.js";
import {
  AlertCircle,
  Check,
  Gauge,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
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

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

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

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return target.isContentEditable;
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const scrubRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [levels, setLevels] = useState<QualityOption[]>([]);
  const [selectedLevel, setSelectedLevel] = useState<number>(-1);
  const [activeAutoLevel, setActiveAutoLevel] = useState<number>(-1);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [seekHud, setSeekHud] = useState<{
    direction: "back" | "forward";
    nonce: number;
  } | null>(null);

  const [cueState, setCueState] = useState<{
    url: string;
    cues: StoryboardCue[];
  }>({ url: "", cues: [] });
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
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

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setControlsVisible(true);
    if (!isPlaying || qualityMenuOpen || speedMenuOpen) return;
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, 2500);
  }, [isPlaying, qualityMenuOpen, speedMenuOpen]);

  const showSeekFeedback = useCallback((direction: "back" | "forward") => {
    if (seekHudTimerRef.current) {
      clearTimeout(seekHudTimerRef.current);
    }
    setSeekHud({ direction, nonce: Date.now() });
    seekHudTimerRef.current = setTimeout(() => {
      setSeekHud(null);
    }, 650);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (seekHudTimerRef.current) clearTimeout(seekHudTimerRef.current);
    };
  }, []);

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

  // Sync fullscreen state
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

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

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || fatalError) return;
    if (video.paused || video.ended) {
      video.play().catch(() => {
        // Ignore play interruption
      });
    } else {
      video.pause();
    }
    scheduleHideControls();
  }, [fatalError, scheduleHideControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) {
        video.volume = 0.5;
        setVolume(0.5);
      }
      setIsMuted(false);
    } else {
      video.muted = true;
      setIsMuted(true);
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const toggleFullscreen = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    if (document.fullscreenElement === container) {
      document.exitFullscreen().catch(() => {
        // Ignore fullscreen exit error
      });
    } else {
      container.requestFullscreen?.().catch(() => {
        // Ignore fullscreen request error
      });
    }
    scheduleHideControls();
  }, [scheduleHideControls]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video || fatalError) return;
      const maxTime = Number.isFinite(video.duration) ? video.duration : Infinity;
      const nextTime = Math.max(0, Math.min(maxTime, video.currentTime + deltaSeconds));
      video.currentTime = nextTime;
      setCurrentTime(nextTime);
      showSeekFeedback(deltaSeconds < 0 ? "back" : "forward");
      scheduleHideControls();
    },
    [fatalError, scheduleHideControls, showSeekFeedback],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;

      switch (e.key) {
        case "ArrowLeft":
          e.preventDefault();
          seekBy(-10);
          break;
        case "ArrowRight":
          e.preventDefault();
          seekBy(10);
          break;
        case " ":
        case "k":
        case "K":
          e.preventDefault();
          togglePlayPause();
          break;
        case "m":
        case "M":
          e.preventDefault();
          toggleMute();
          break;
        case "f":
        case "F":
          e.preventDefault();
          toggleFullscreen();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [seekBy, togglePlayPause, toggleMute, toggleFullscreen]);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const nextVol = Number(e.target.value);
    video.volume = nextVol;
    video.muted = nextVol === 0;
    setVolume(nextVol);
    setIsMuted(nextVol === 0);
    scheduleHideControls();
  };

  const handleSelectPlaybackRate = (rate: number) => {
    const video = videoRef.current;
    if (video) {
      video.playbackRate = rate;
    }
    setPlaybackRate(rate);
    setSpeedMenuOpen(false);
    scheduleHideControls();
  };

  const handleSelectQuality = (levelIndex: number) => {
    setSelectedLevel(levelIndex);
    setQualityMenuOpen(false);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
    scheduleHideControls();
  };

  const updateBufferedProgress = (video: HTMLVideoElement) => {
    const vidDuration = video.duration;
    if (!Number.isFinite(vidDuration) || vidDuration <= 0) {
      setBufferedPct(0);
      return;
    }
    const buffered = video.buffered;
    if (buffered.length === 0) {
      setBufferedPct(0);
      return;
    }
    const end = buffered.end(buffered.length - 1);
    setBufferedPct(Math.min(100, (end / vidDuration) * 100));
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
    const nextTime = ratio * duration;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    scheduleHideControls();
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

  const showControlsBar =
    !fatalError &&
    (!isPlaying || controlsVisible || qualityMenuOpen || speedMenuOpen);

  return (
    <div
      ref={containerRef}
      onMouseMove={scheduleHideControls}
      onMouseLeave={() => {
        setHoverInfo(null);
        if (isPlaying && !qualityMenuOpen && !speedMenuOpen) {
          setControlsVisible(false);
        }
      }}
      className={`relative w-full aspect-video rounded-2xl overflow-hidden bg-[#141414] border border-[#525252] select-none ${className}`}
    >
      <video
        ref={videoRef}
        playsInline
        poster={resolvedPoster || undefined}
        onClick={() => {
          setQualityMenuOpen(false);
          setSpeedMenuOpen(false);
          togglePlayPause();
        }}
        className="w-full h-full object-contain bg-black cursor-pointer"
        onEnded={() => {
          setIsPlaying(false);
          setControlsVisible(true);
          onEnded?.();
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          updateBufferedProgress(e.currentTarget);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
          updateBufferedProgress(e.currentTarget);
        }}
        onProgress={(e) => updateBufferedProgress(e.currentTarget)}
        onPlay={() => {
          setIsPlaying(true);
          scheduleHideControls();
        }}
        onPause={() => {
          setIsPlaying(false);
          setControlsVisible(true);
        }}
        onRateChange={(e) => setPlaybackRate(e.currentTarget.playbackRate)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => {
          setIsBuffering(false);
          setIsPlaying(true);
        }}
        onCanPlay={() => setIsBuffering(false)}
      />

      {/* Buffering indicator */}
      {isBuffering && !fatalError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
          <Loader2 className="w-8 h-8 text-[#9bf73c] animate-spin" />
        </div>
      )}

      {/* Transient ±10s Seek HUD */}
      {seekHud && !fatalError && (
        <div
          key={seekHud.nonce}
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#141414]/85 border border-[#525252] text-[#ececec] text-xs font-bold shadow-xl backdrop-blur-xs ${
            seekHud.direction === "back" ? "left-6" : "right-6"
          }`}
        >
          {seekHud.direction === "back" ? (
            <>
              <RotateCcw className="w-4 h-4 text-[#9bf73c]" />
              <span>-10s</span>
            </>
          ) : (
            <>
              <span>+10s</span>
              <RotateCw className="w-4 h-4 text-[#9bf73c]" />
            </>
          )}
        </div>
      )}

      {/* Single YouTube-style Bottom Control Bar */}
      {!fatalError && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#141414]/95 via-[#141414]/70 to-transparent px-3 pt-8 pb-2.5 transition-opacity duration-200 ${
            showControlsBar ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        >
          {/* Single Scrubbable Progress Bar */}
          <div className="relative mb-2.5 group/scrub">
            {hoverInfo && duration > 0 && (
              <div
                className="pointer-events-none absolute bottom-5 -translate-x-1/2 flex flex-col items-center gap-1"
                style={{
                  left: `${Math.max(48, hoverInfo.leftPx)}px`,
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
                <span className="px-2 py-0.5 rounded-full bg-[#141414]/95 border border-[#525252] text-[11px] font-mono text-[#9bf73c]">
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
              aria-label="Thanh tua video"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              className="relative h-1.5 group-hover/scrub:h-2 w-full rounded-full bg-[#2d2d2d]/90 cursor-pointer transition-all"
            >
              {/* Buffered track */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-[#525252]"
                style={{ width: `${bufferedPct}%` }}
              />
              {/* Played track */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-[#9bf73c]"
                style={{ width: `${progressPct}%` }}
              />
              {/* Scrubber thumb */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#9bf73c] shadow opacity-0 group-hover/scrub:opacity-100 transition-opacity"
                style={{ left: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Controls Row */}
          <div className="flex items-center justify-between gap-2">
            {/* Left Controls: Play/Pause, Volume, Time */}
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? "Tạm dừng" : "Phát"}
                className="p-1.5 rounded-lg text-[#ececec] hover:text-[#9bf73c] hover:bg-[#2d2d2d]/80 transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <Play className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>

              <div className="flex items-center gap-1.5 group/vol">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
                  className="p-1.5 rounded-lg text-[#ececec] hover:text-[#9bf73c] hover:bg-[#2d2d2d]/80 transition-colors cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" />
                  ) : (
                    <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  aria-label="Âm lượng"
                  className="w-14 sm:w-20 h-1 accent-[#9bf73c] cursor-pointer"
                />
              </div>

              <span className="text-[11px] sm:text-xs font-mono text-[#ececec] tabular-nums">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            {/* Right Controls: Speed, Quality, Fullscreen */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              {/* Playback Speed Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSpeedMenuOpen((prev) => !prev);
                    setQualityMenuOpen(false);
                  }}
                  aria-label="Tốc độ phát"
                  className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2d2d2d]/85 hover:bg-[#3d3d3d] border border-[#525252] text-[11px] font-semibold text-[#ececec] transition-colors cursor-pointer"
                >
                  <Gauge className="w-3.5 h-3.5 text-[#9bf73c]" />
                  <span>{playbackRate}x</span>
                </button>

                {speedMenuOpen && (
                  <div className="absolute right-0 bottom-9 w-28 rounded-xl bg-[#2d2d2d] border border-[#525252] py-1 shadow-xl overflow-hidden z-30">
                    {PLAYBACK_RATES.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => handleSelectPlaybackRate(rate)}
                        className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          playbackRate === rate
                            ? "bg-[#9bf73c] text-[#1c1c1c]"
                            : "text-[#ececec] hover:bg-[#3d3d3d]"
                        }`}
                      >
                        <span>{rate}x</span>
                        {playbackRate === rate && (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Quality Selector */}
              {levels.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setQualityMenuOpen((prev) => !prev);
                      setSpeedMenuOpen(false);
                    }}
                    aria-label="Chọn độ phân giải"
                    className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#2d2d2d]/85 hover:bg-[#3d3d3d] border border-[#525252] text-[11px] font-semibold text-[#ececec] transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#9bf73c]" />
                    <span className="hidden sm:inline">{currentQualityLabel}</span>
                  </button>

                  {qualityMenuOpen && (
                    <div className="absolute right-0 bottom-9 w-40 rounded-xl bg-[#2d2d2d] border border-[#525252] py-1 shadow-xl overflow-hidden z-30">
                      <button
                        type="button"
                        onClick={() => handleSelectQuality(-1)}
                        className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          selectedLevel === -1
                            ? "bg-[#9bf73c] text-[#1c1c1c]"
                            : "text-[#ececec] hover:bg-[#3d3d3d]"
                        }`}
                      >
                        <span>Auto (ABR)</span>
                        {selectedLevel === -1 && (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {levels.map((lvl) => (
                        <button
                          key={lvl.index}
                          type="button"
                          onClick={() => handleSelectQuality(lvl.index)}
                          className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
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

              {/* Fullscreen Toggle */}
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
                className="p-1.5 rounded-lg text-[#ececec] hover:text-[#9bf73c] hover:bg-[#2d2d2d]/80 transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize className="w-4 h-4 sm:w-5 sm:h-5" />
                ) : (
                  <Maximize className="w-4 h-4 sm:w-5 sm:h-5" />
                )}
              </button>
            </div>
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

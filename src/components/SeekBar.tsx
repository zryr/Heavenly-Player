import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bookmark, Film } from 'lucide-react';
import type { SeekThumbnailSampler } from '../engine/seekThumbnailSampler';
import { findActiveChapter } from '../lib/chapterLogic';
import { stripBookmarkMarkdown } from '../lib/bookmarkMarkdown';
import { formatTime } from '../lib/format';
import { getBookmarkMarkerMotionSpec } from '../lib/layoutTransitionLogic';
import {
  computePreviewCardPosition,
  computeThumbnailDimensions,
} from '../lib/seekThumbnailLogic';
import {
  clampProgressPct,
  isPendingSeekResolved,
  shouldTreatDeltaAsSeekJump,
  stepSmoothSeekPercent,
  type SmoothSeekMode,
} from '../lib/seekSmoothLogic';
import {
  computeAbLoopVisualRange,
  type AbLoopState,
} from '../lib/playbackToolsLogic';
import type { NormalizedChapter, VideoBookmark } from '../types/player';

interface SeekBarProps {
  currentTime: number;
  duration: number;
  bufferedRanges: Array<{ start: number; end: number }>;
  bookmarks?: VideoBookmark[];
  recentlySavedBookmarkId?: string | null;
  bookmarkSavePulseKey?: number;
  chapters?: NormalizedChapter[];
  abLoop?: AbLoopState;
  thumbnailSampler?: SeekThumbnailSampler | null;
  videoWidth?: number;
  videoHeight?: number;
  disabled?: boolean;
  onSeek: (timeSec: number) => void;
  onScrubStateChange?: (scrubbing: boolean) => void;
  onScrubTimeChange?: (timeSec: number | null) => void;
}

/**
 * Accessible seek bar implementing WAI-ARIA slider semantics, buffered range display,
 * chapter segment dividers & Skip Intro/Outro span highlights, floating live-sampled
 * thumbnail preview card on hover and touch scrub, smooth exponentially-damped thumb
 * and fill tracking during mouse/touch seeking, bookmark markers, keyboard stepping,
 * and a 44px-tall touch scrub target.
 */
export const SeekBar: React.FC<SeekBarProps> = ({
  currentTime,
  duration,
  bufferedRanges,
  bookmarks = [],
  recentlySavedBookmarkId = null,
  bookmarkSavePulseKey = 0,
  chapters = [],
  abLoop,
  thumbnailSampler = null,
  videoWidth = 0,
  videoHeight = 0,
  disabled = false,
  onSeek,
  onScrubStateChange,
  onScrubTimeChange,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  const [trackWidth, setTrackWidth] = useState<number>(600);
  const [dragging, setDragging] = useState(false);
  const [dragTime, setDragTime] = useState<number | null>(null);
  const [pendingSeekTime, setPendingSeekTime] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number>(0);

  // Live sampled thumbnail preview state
  const [previewFrameUrl, setPreviewFrameUrl] = useState<string | null>(null);
  const [previewExact, setPreviewExact] = useState<boolean>(false);
  const [previewBucketSec, setPreviewBucketSec] = useState<number | null>(null);
  const [samplerSupported, setSamplerSupported] = useState<boolean>(true);

  const safeDuration = duration > 0 && Number.isFinite(duration) ? duration : 0;
  const displayedTime =
    dragging && dragTime !== null
      ? dragTime
      : pendingSeekTime !== null
      ? pendingSeekTime
      : currentTime;
  const progressPct =
    safeDuration > 0 ? clampProgressPct((displayedTime / safeDuration) * 100) : 0;

  // Smooth rAF interpolation state (updates DOM refs directly at 60/120fps without React re-renders)
  const visualPctRef = useRef<number>(progressPct);
  const targetPctRef = useRef<number>(progressPct);
  const prevTargetPctRef = useRef<number>(progressPct);
  const prevDurationRef = useRef<number>(safeDuration);
  const modeRef = useRef<SmoothSeekMode>('playback');
  const rafIdRef = useRef<number | null>(null);
  const lastFrameMsRef = useRef<number | null>(null);
  const pendingSeekTimerRef = useRef<number | null>(null);
  const reducedMotionRef = useRef<boolean>(false);

  const clearPendingSeekTimer = useCallback(() => {
    if (pendingSeekTimerRef.current !== null) {
      window.clearTimeout(pendingSeekTimerRef.current);
      pendingSeekTimerRef.current = null;
    }
  }, []);

  const stopSmoothRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    lastFrameMsRef.current = null;
  }, []);

  const applyVisualPctToDom = useCallback((pct: number) => {
    const safePct = clampProgressPct(pct);
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${safePct / 100})`;
    }
    if (thumbRef.current) {
      thumbRef.current.style.left = `${safePct}%`;
      thumbRef.current.setAttribute('data-visual-pct', safePct.toFixed(2));
    }
  }, []);

  // Track user's prefers-reduced-motion preference dynamically
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Clear pendingSeekTime once the video element's currentTime catches up
  useEffect(() => {
    if (pendingSeekTime === null) return;
    if (isPendingSeekResolved(pendingSeekTime, currentTime)) {
      clearPendingSeekTimer();
      setPendingSeekTime(null);
    }
  }, [currentTime, pendingSeekTime, clearPendingSeekTimer]);

  // Propagate live scrub/pending time to TransportBar readout
  useEffect(() => {
    if (!onScrubTimeChange) return;
    if (dragging && dragTime !== null) {
      onScrubTimeChange(dragTime);
    } else if (pendingSeekTime !== null) {
      onScrubTimeChange(pendingSeekTime);
    } else {
      onScrubTimeChange(null);
    }
  }, [dragging, dragTime, pendingSeekTime, onScrubTimeChange]);

  // Cleanup rAF and timers on unmount
  useEffect(() => {
    return () => {
      stopSmoothRaf();
      clearPendingSeekTimer();
    };
  }, [stopSmoothRaf, clearPendingSeekTimer]);

  // Apply initial DOM position synchronously before first paint
  useLayoutEffect(() => {
    applyVisualPctToDom(visualPctRef.current);
  }, [applyVisualPctToDom]);

  // Drive smooth trailing follow during mouse/touch scrub and discrete seek jumps
  useEffect(() => {
    const prevDuration = prevDurationRef.current;
    const prevTarget = prevTargetPctRef.current;
    prevDurationRef.current = safeDuration;
    prevTargetPctRef.current = progressPct;
    targetPctRef.current = progressPct;

    // Snap immediately when loading a new media duration or resetting to idle
    if (Math.abs(safeDuration - prevDuration) > 0.5 || safeDuration <= 0) {
      stopSmoothRaf();
      modeRef.current = 'playback';
      visualPctRef.current = progressPct;
      applyVisualPctToDom(progressPct);
      return;
    }

    let nextMode: SmoothSeekMode;
    if (dragging) {
      nextMode = 'scrub';
    } else if (
      pendingSeekTime !== null ||
      shouldTreatDeltaAsSeekJump(prevTarget, progressPct)
    ) {
      nextMode = 'jump';
    } else if (rafIdRef.current !== null) {
      // Preserve an in-flight glide instead of snapping abruptly on a tiny playback tick
      nextMode = modeRef.current;
    } else {
      nextMode = 'playback';
    }
    modeRef.current = nextMode;

    if (reducedMotionRef.current || nextMode === 'playback') {
      stopSmoothRaf();
      visualPctRef.current = progressPct;
      applyVisualPctToDom(progressPct);
      return;
    }

    if (rafIdRef.current !== null) return;

    const tick = (nowMs: number) => {
      const dtMs =
        lastFrameMsRef.current === null ? 16.67 : Math.max(0, nowMs - lastFrameMsRef.current);
      lastFrameMsRef.current = nowMs;

      const step = stepSmoothSeekPercent(
        visualPctRef.current,
        targetPctRef.current,
        dtMs,
        modeRef.current,
        reducedMotionRef.current
      );
      visualPctRef.current = step.value;
      applyVisualPctToDom(step.value);

      if (step.settled) {
        rafIdRef.current = null;
        lastFrameMsRef.current = null;
      } else {
        rafIdRef.current = window.requestAnimationFrame(tick);
      }
    };

    lastFrameMsRef.current = null;
    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [progressPct, safeDuration, dragging, pendingSeekTime, applyVisualPctToDom, stopSmoothRaf]);

  // Measure track width for pixel-accurate edge clamping of the thumbnail card
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const updateWidth = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) setTrackWidth(rect.width);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Track sampler availability & clear stale preview when sampler/duration resets
  useEffect(() => {
    setPreviewFrameUrl(null);
    setPreviewExact(false);
    setPreviewBucketSec(null);
    clearPendingSeekTimer();
    setPendingSeekTime(null);
    if (!thumbnailSampler) {
      setSamplerSupported(false);
      return;
    }
    setSamplerSupported(thumbnailSampler.isSupported());
    return thumbnailSampler.subscribeState(() => {
      setSamplerSupported(thumbnailSampler.isSupported());
    });
  }, [thumbnailSampler, safeDuration, clearPendingSeekTimer]);

  const previewTime = dragging ? dragTime : hoverTime;

  // Request a sampled thumbnail whenever previewTime changes
  useEffect(() => {
    if (previewTime === null || safeDuration <= 0 || !thumbnailSampler) {
      thumbnailSampler?.cancelActiveScrub();
      return;
    }

    let cancelled = false;
    thumbnailSampler.requestScrubFrame(previewTime, safeDuration, (res) => {
      if (cancelled) return;
      setPreviewFrameUrl(res.dataUrl);
      setPreviewExact(res.exact);
      setPreviewBucketSec(res.bucketSec);
    });

    return () => {
      cancelled = true;
    };
  }, [previewTime, safeDuration, thumbnailSampler]);

  // Reset active scrub state cleanly if SeekBar becomes disabled or media resets mid-drag
  useEffect(() => {
    if ((disabled || safeDuration <= 0) && dragging) {
      setDragging(false);
      setDragTime(null);
      setHoverTime(null);
      thumbnailSampler?.cancelActiveScrub();
      onScrubStateChange?.(false);
    }
  }, [disabled, safeDuration, dragging, thumbnailSampler, onScrubStateChange]);

  const commitSeekWithHold = useCallback(
    (targetTimeSec: number) => {
      const clamped = Math.max(0, Math.min(safeDuration, targetTimeSec));
      clearPendingSeekTimer();
      setPendingSeekTime(clamped);
      pendingSeekTimerRef.current = window.setTimeout(() => {
        setPendingSeekTime(null);
        pendingSeekTimerRef.current = null;
      }, 550);
      onSeek(clamped);
    },
    [safeDuration, clearPendingSeekTimer, onSeek]
  );

  const clientXToTime = useCallback(
    (clientX: number): { time: number; pct: number } => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || safeDuration <= 0) {
        return { time: 0, pct: 0 };
      }
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return { time: ratio * safeDuration, pct: ratio * 100 };
    },
    [safeDuration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
    const { time, pct } = clientXToTime(e.clientX);
    clearPendingSeekTimer();
    setPendingSeekTime(null);
    setDragging(true);
    setDragTime(time);
    setHoverTime(time);
    setHoverPercent(pct);
    onScrubStateChange?.(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    const { time, pct } = clientXToTime(e.clientX);
    setHoverTime(time);
    setHoverPercent(pct);
    if (dragging) {
      setDragTime(time);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const { time } = clientXToTime(e.clientX);
    setDragging(false);
    setDragTime(null);
    // On touch pointers, dismiss the hover card cleanly when finger lifts
    if (e.pointerType === 'touch') {
      setHoverTime(null);
      thumbnailSampler?.cancelActiveScrub();
    }
    onScrubStateChange?.(false);
    commitSeekWithHold(time);
  };

  const handlePointerCancel = () => {
    if (!dragging) return;
    setDragging(false);
    setDragTime(null);
    setHoverTime(null);
    thumbnailSampler?.cancelActiveScrub();
    onScrubStateChange?.(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || safeDuration <= 0) return;
    const step = e.shiftKey ? 15 : 5;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      commitSeekWithHold(Math.min(safeDuration, displayedTime + step));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      commitSeekWithHold(Math.max(0, displayedTime - step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      commitSeekWithHold(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      commitSeekWithHold(safeDuration);
    }
  };

  const hoveredChapter = useMemo(() => {
    if (previewTime === null || chapters.length === 0) return null;
    return findActiveChapter(chapters, previewTime);
  }, [previewTime, chapters]);

  const nearbyBookmark = useMemo(() => {
    if (previewTime === null || bookmarks.length === 0 || safeDuration <= 0) return null;
    const thresholdSec = Math.max(1.2, safeDuration * 0.015);
    let closest: VideoBookmark | null = null;
    let bestDist = Infinity;
    for (const bm of bookmarks) {
      const d = Math.abs(bm.timeSec - previewTime);
      if (d <= thresholdSec && d < bestDist) {
        bestDist = d;
        closest = bm;
      }
    }
    return closest;
  }, [previewTime, bookmarks, safeDuration]);

  const thumbDims = useMemo(() => {
    if (videoWidth > 0 && videoHeight > 0) {
      return computeThumbnailDimensions(videoWidth, videoHeight, 192, 112);
    }
    if (thumbnailSampler) {
      return thumbnailSampler.getDimensions();
    }
    return { width: 192, height: 108 };
  }, [videoWidth, videoHeight, thumbnailSampler]);

  const cardWidthPx = thumbDims.width + 12; // 6px horizontal frame padding on each side
  const cardPos = useMemo(
    () => computePreviewCardPosition(hoverPercent, trackWidth, cardWidthPx, 4),
    [hoverPercent, trackWidth, cardWidthPx]
  );

  const hoveredSkipLabel =
    hoveredChapter?.skipKind === 'intro'
      ? 'Intro'
      : hoveredChapter?.skipKind === 'outro'
      ? 'Outro'
      : null;

  const abRange = useMemo(
    () => (abLoop ? computeAbLoopVisualRange(abLoop, safeDuration) : null),
    [abLoop, safeDuration]
  );

  return (
    <div className="relative w-full select-none group">
      {/* Floating Thumbnail Preview Card on hover / touch scrub */}
      {previewTime !== null && safeDuration > 0 && (
        <div
          aria-hidden="true"
          data-testid="seekbar-thumbnail-preview"
          data-preview-time={previewTime.toFixed(2)}
          data-preview-bucket={previewBucketSec !== null ? String(previewBucketSec) : ''}
          data-preview-exact={previewExact ? 'true' : 'false'}
          style={{
            left: `${cardPos.leftPx}px`,
            width: `${cardWidthPx}px`,
          }}
          className="pointer-events-none absolute bottom-full mb-2.5 -translate-x-1/2 z-30 rounded-xl bg-[#0F172A]/96 backdrop-blur-md border border-[#38BDF8]/40 p-1.5 shadow-[0_14px_34px_rgba(3,7,18,0.85)]"
        >
          {/* Captured Frame Box */}
          <div
            style={{
              width: `${thumbDims.width}px`,
              height: `${thumbDims.height}px`,
            }}
            className="relative mx-auto rounded-lg overflow-hidden bg-[#030712] border border-[rgba(186,230,253,0.14)] flex items-center justify-center"
          >
            {previewFrameUrl ? (
              <img
                src={previewFrameUrl}
                alt=""
                data-testid="seekbar-preview-image"
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                data-testid="seekbar-preview-placeholder"
                className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#0F172A] via-[#030712] to-[#0F172A] text-[#64748B]"
              >
                <Film className="w-5 h-5 text-[#38BDF8]/65" />
                <span className="text-[10px] font-medium text-[#94A3B8]">
                  {samplerSupported ? 'Sampling frame…' : 'Preview unavailable'}
                </span>
              </div>
            )}

            {/* Intro/Outro badge inside preview frame */}
            {hoveredSkipLabel && (
              <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#030712]/85 border border-[#38BDF8]/45 text-[9px] font-semibold uppercase tracking-wider text-[#BAE6FD]">
                {hoveredSkipLabel}
              </span>
            )}

            {/* Exact Timestamp Readout */}
            <div
              data-testid="seekbar-preview-time"
              className="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#030712]/88 border border-[rgba(186,230,253,0.2)] text-[11px] font-mono font-semibold tabular-nums text-[#F8FAFC] shadow"
            >
              {formatTime(previewTime)}
            </div>
          </div>

          {/* Chapter title & nearby bookmark footer */}
          {(hoveredChapter || nearbyBookmark) && (
            <div className="mt-1.5 px-1 space-y-0.5 text-center">
              {hoveredChapter && (
                <div
                  data-testid="seekbar-preview-chapter"
                  className="text-[11px] font-medium text-[#BAE6FD] truncate"
                >
                  <span className="font-mono text-[10px] text-[#64748B] mr-1">
                    {String(hoveredChapter.index + 1).padStart(2, '0')}
                  </span>
                  {hoveredChapter.title}
                </div>
              )}
              {nearbyBookmark && (
                <div className="space-y-0.5">
                  <div
                    data-testid="seekbar-preview-bookmark"
                    className="text-[10px] text-[#38BDF8] inline-flex items-center justify-center gap-1 max-w-full truncate"
                  >
                    <Bookmark className="w-2.5 h-2.5 fill-current shrink-0" />
                    <span className="truncate">{nearbyBookmark.label}</span>
                  </div>
                  {(nearbyBookmark.tags?.length || nearbyBookmark.note) && (
                    <div
                      data-testid="seekbar-preview-bookmark-meta"
                      className="text-[9.5px] text-[#94A3B8] truncate px-0.5"
                    >
                      {nearbyBookmark.tags && nearbyBookmark.tags.length > 0
                        ? nearbyBookmark.tags
                            .slice(0, 3)
                            .map((t) => `#${t}`)
                            .join(' · ')
                        : stripBookmarkMarkdown(nearbyBookmark.note ?? '')}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Downward caret aligned with exact cursor position */}
          <div
            aria-hidden="true"
            style={{
              left: `calc(50% + ${cardPos.caretOffsetPx}px)`,
            }}
            className="absolute -bottom-[5px] -translate-x-1/2 w-2.5 h-2.5 rotate-45 bg-[#0F172A] border-r border-b border-[#38BDF8]/40"
          />
        </div>
      )}

      {/* 44px touch-friendly hit area */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Seek timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(displayedTime)}
        aria-valuetext={`${formatTime(displayedTime)} of ${formatTime(safeDuration)}`}
        aria-disabled={disabled}
        data-testid="seekbar-track"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (!dragging) {
            setHoverTime(null);
            thumbnailSampler?.cancelActiveScrub();
          }
        }}
        onKeyDown={handleKeyDown}
        className={`group/track relative flex items-center h-10 md:h-7 w-full touch-none ${
          disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {/* Rail */}
        <div
          className={`relative w-full rounded-full bg-[#BAE6FD]/18 overflow-hidden transition-[height] duration-150 ${
            dragging ? 'h-1.5' : 'h-[3px] group-hover:h-1.5 group-focus-visible/track:h-1.5'
          }`}
        >
          {/* Buffered segments */}
          {safeDuration > 0 &&
            bufferedRanges.map((range, i) => {
              const left = Math.max(0, Math.min(100, (range.start / safeDuration) * 100));
              const width = Math.max(
                0,
                Math.min(100 - left, ((range.end - range.start) / safeDuration) * 100)
              );
              return (
                <div
                  key={i}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className="absolute top-0 bottom-0 bg-[#BAE6FD]/30"
                />
              );
            })}

          {/* Subtle Skip Intro / Skip Outro chapter spans */}
          {safeDuration > 0 &&
            chapters
              .filter((ch) => ch.skipKind !== null && ch.duration > 0)
              .map((ch) => {
                const left = Math.max(0, Math.min(100, (ch.start / safeDuration) * 100));
                const width = Math.max(
                  0,
                  Math.min(100 - left, (ch.duration / safeDuration) * 100)
                );
                return (
                  <div
                    key={`skip-${ch.id}`}
                    data-testid="seekbar-skip-span"
                    style={{ left: `${left}%`, width: `${width}%` }}
                    className="absolute top-0 bottom-0 bg-[#BAE6FD]/45"
                  />
                );
              })}

          {/* Hover guide highlight (tracks exact pointer immediately while thumb glides smoothly) */}
          {previewTime !== null && safeDuration > 0 && (
            <div
              style={{ width: `${hoverPercent}%` }}
              className="absolute top-0 bottom-0 left-0 bg-[#BAE6FD]/22"
            />
          )}

          {/* Sky blue progress fill (GPU-composited scaleX synchronized with smooth thumb) */}
          <div
            ref={fillRef}
            data-testid="seekbar-progress-fill"
            className="absolute inset-0 origin-left bg-[#38BDF8] will-change-transform"
          />

          {/* A–B segment loop span highlight */}
          {abRange && abRange.endPct !== null && abRange.widthPct > 0 && (
            <div
              data-testid="seekbar-ab-loop-span"
              style={{ left: `${abRange.startPct}%`, width: `${abRange.widthPct}%` }}
              className="pointer-events-none absolute top-0 bottom-0 bg-[#BAE6FD]/65"
            />
          )}

          {/* Chapter boundary divider ticks */}
          {safeDuration > 0 &&
            chapters
              .filter((ch) => ch.start > 0.25)
              .map((ch) => {
                const pct = Math.max(0, Math.min(100, (ch.start / safeDuration) * 100));
                return (
                  <div
                    key={`div-${ch.id}`}
                    data-testid="seekbar-chapter-divider"
                    style={{ left: `${pct}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#030712]/90"
                  />
                );
              })}
        </div>

        {/* A–B segment loop endpoint markers */}
        {abRange && abLoop?.startSec !== null && abLoop?.startSec !== undefined && (
          <div
            aria-hidden="true"
            data-testid="seekbar-ab-marker-a"
            title={`Loop A · ${formatTime(abLoop.startSec)}`}
            style={{ left: `${abRange.startPct}%` }}
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[3px] h-3.5 rounded-full bg-[#F8FAFC] ring-1 ring-[#38BDF8] shadow-sm"
          />
        )}
        {abRange && abRange.endPct !== null && abLoop?.endSec !== null && abLoop?.endSec !== undefined && (
          <div
            aria-hidden="true"
            data-testid="seekbar-ab-marker-b"
            title={`Loop B · ${formatTime(abLoop.endSec)}`}
            style={{ left: `${abRange.endPct}%` }}
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[3px] h-3.5 rounded-full bg-[#F8FAFC] ring-1 ring-[#38BDF8] shadow-sm"
          />
        )}

        {/* Timestamp bookmark markers with subtle spring scale entrance & save emphasis */}
        <AnimatePresence initial={false}>
          {safeDuration > 0 &&
            bookmarks.map((bm) => {
              const pct = Math.max(0, Math.min(100, (bm.timeSec / safeDuration) * 100));
              const isJustSaved =
                Boolean(recentlySavedBookmarkId) && bm.id === recentlySavedBookmarkId;
              const markerMotion = getBookmarkMarkerMotionSpec(
                isJustSaved,
                prefersReducedMotion
              );
              return (
                <motion.div
                  key={bm.id}
                  aria-hidden="true"
                  title={`${bm.label} (${formatTime(bm.timeSec)})`}
                  data-testid="seekbar-bookmark-marker"
                  data-just-saved={isJustSaved ? 'true' : 'false'}
                  data-marker-motion={prefersReducedMotion ? 'reduced' : 'spring'}
                  style={{ left: `${pct}%` }}
                  initial={markerMotion.initial}
                  animate={markerMotion.animate}
                  exit={markerMotion.exit}
                  transition={markerMotion.transition}
                  className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                >
                  {markerMotion.showHaloRing && (
                    <motion.span
                      key={`halo-${bookmarkSavePulseKey}`}
                      initial={{ opacity: 0.78, scale: 0.85 }}
                      animate={{ opacity: 0, scale: 2.25 }}
                      transition={{ duration: 0.46, ease: [0.16, 1, 0.3, 1] }}
                      className="pointer-events-none absolute w-3 h-3 rounded-full border border-[#7DD3FC]/90 bg-[#38BDF8]/25 will-change-transform"
                    />
                  )}
                  <motion.span
                    key={isJustSaved ? `pill-${bookmarkSavePulseKey}` : 'pill-steady'}
                    initial={
                      isJustSaved && !prefersReducedMotion ? { scale: 0.72 } : false
                    }
                    animate={{ scale: 1 }}
                    transition={markerMotion.transition.scale}
                    className={`block w-1.5 h-3 rounded-full ring-1 ring-[#030712] will-change-transform ${
                      isJustSaved
                        ? 'bg-[#7DD3FC] shadow-[0_0_10px_rgba(56,189,248,0.85)]'
                        : 'bg-[#BAE6FD] shadow-sm'
                    }`}
                  />
                </motion.div>
              );
            })}
        </AnimatePresence>

        {/* Responsive smooth-following scrub thumb */}
        <div
          ref={thumbRef}
          aria-hidden="true"
          data-testid="seekbar-thumb"
          data-target-pct={progressPct.toFixed(2)}
          data-dragging={dragging ? 'true' : 'false'}
          className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#38BDF8] border-2 border-[#030712] will-change-[left] transition-[transform,width,height,box-shadow] duration-150 ${
            dragging
              ? 'w-4 h-4 scale-100 shadow-[0_0_12px_rgba(56,189,248,0.65)]'
              : 'w-3.5 h-3.5 shadow-md scale-0 group-hover:scale-100 group-focus-visible/track:scale-100 md:scale-0 max-md:scale-100'
          }`}
        />
      </div>
    </div>
  );
};

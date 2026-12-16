import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, GripVertical, X } from 'lucide-react';
import {
  SPLIT_COMPARE_DEFAULT_PCT,
  SPLIT_COMPARE_MAX_PCT,
  SPLIT_COMPARE_MIN_PCT,
  computeSplitPointerPct,
  computeSplitRawClipPath,
  getSplitSideLabels,
  stepSplitPositionPct,
} from '../lib/splitCompareLogic';

interface SplitCompareOverlayProps {
  active: boolean;
  splitPct: number;
  swapped: boolean;
  enhancementSummary: string;
  hasEnhancement: boolean;
  controlsVisible: boolean;
  isPlaying: boolean;
  currentTime: number;
  videoFitClass: string;
  stageTransformStyle?: string;
  getRawVideoSource: () => HTMLVideoElement | HTMLCanvasElement | null;
  onSplitPctChange: (nextPct: number) => void;
  onToggleSwap: () => void;
  onClose: () => void;
  onActivity?: () => void;
}

/**
 * Interactive Split-Screen Before/After Visual Compare Curtain.
 *
 * Renders the raw, unprocessed video frame onto a synchronized DPR-aware canvas clipped
 * strictly to one side of the vertical divider (working identically across CSS color grading,
 * gamma filters, AND WebGL2 Anime4K shaders with zero duplicate audio or decoders), while
 * exposing an accessible, draggable mouse/touch/keyboard wipe handle directly on the stage.
 */
export const SplitCompareOverlay: React.FC<SplitCompareOverlayProps> = ({
  active,
  splitPct,
  swapped,
  enhancementSummary,
  hasEnhancement,
  controlsVisible,
  isPlaying,
  currentTime,
  videoFitClass,
  stageTransformStyle,
  getRawVideoSource,
  onSplitPctChange,
  onToggleSwap,
  onClose,
  onActivity,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const rawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDrawnVideoTimeRef = useRef<number>(-1);
  const [dragging, setDragging] = useState(false);

  const drawRawFrame = useCallback((force = false) => {
    const canvas = rawCanvasRef.current;
    const src = getRawVideoSource();
    if (!canvas || !src) return;

    const srcW = src instanceof HTMLVideoElement ? src.videoWidth : src.width;
    const srcH = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
    if (srcW <= 0 || srcH <= 0) return;
    if (src instanceof HTMLVideoElement) {
      if (src.readyState < 2) return;
      if (!force && src.currentTime === lastDrawnVideoTimeRef.current) return;
      lastDrawnVideoTimeRef.current = src.currentTime;
    }

    // Cap backing store cleanly at 1920px wide while preserving exact natural aspect ratio
    const scale = srcW > 1920 ? 1920 / srcW : 1;
    const targetW = Math.max(2, Math.round(srcW * scale));
    const targetH = Math.max(2, Math.round(srcH * scale));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(src, 0, 0, targetW, targetH);
    } catch {
      // Ignore transient frame decode states
    }
  }, [getRawVideoSource]);

  // Keep raw comparison canvas tightly synced to live video frames via rAF without redundant copies
  useEffect(() => {
    if (!active) return;
    lastDrawnVideoTimeRef.current = -1;
    drawRawFrame(true);

    if (!isPlaying) return;

    let cancelled = false;
    let rafId = 0;

    const loop = () => {
      if (cancelled) return;
      drawRawFrame(false);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [active, isPlaying, drawRawFrame]);

  // Immediate redraw when paused and scrubbing or seeking to a new frame
  useEffect(() => {
    if (!active || isPlaying) return;
    drawRawFrame(true);
  }, [active, isPlaying, currentTime, drawRawFrame]);

  if (!active) return null;

  const clipPath = computeSplitRawClipPath(splitPct, swapped);
  const labels = getSplitSideLabels(splitPct, swapped, enhancementSummary);

  const updateFromClientX = (clientX: number) => {
    const host = overlayRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    onSplitPctChange(computeSplitPointerPct(clientX, rect.left, rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onActivity?.();
    setDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.preventDefault();
    e.stopPropagation();
    onActivity?.();
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    e.stopPropagation();
    setDragging(false);
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      onSplitPctChange(stepSplitPositionPct(splitPct, -step));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      onSplitPctChange(stepSplitPositionPct(splitPct, step));
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      onSplitPctChange(SPLIT_COMPARE_MIN_PCT);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      onSplitPctChange(SPLIT_COMPARE_MAX_PCT);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  const topOffsetClass = controlsVisible ? 'top-16 sm:top-[68px]' : 'top-4 sm:top-5';

  return (
    <div
      ref={overlayRef}
      data-testid="split-compare-curtain"
      data-split-pct={splitPct.toFixed(1)}
      data-swapped={swapped ? 'true' : 'false'}
      className="pointer-events-none absolute inset-0 z-[5] select-none"
    >
      {/* Clipped Raw (Original) Canvas Plane — matches framing transform & fit mode pixel-for-pixel */}
      <div
        data-testid="split-compare-raw-clip"
        style={{ clipPath }}
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          style={{ transform: stageTransformStyle }}
          className="hp-video-stage-transform relative w-full h-full flex items-center justify-center"
        >
          <canvas
            ref={rawCanvasRef}
            data-testid="split-compare-raw-canvas"
            className={videoFitClass}
          />
        </div>
      </div>

      {/* Left & Right Side Labels (clean translucent frosted tags that fade if handle nears edge) */}
      <div
        data-testid="split-compare-label-left"
        className={`pointer-events-none absolute left-3 sm:left-5 ${topOffsetClass} z-10 max-w-[38%] px-2.5 py-1 rounded-lg bg-[#070E1D]/78 backdrop-blur-md border border-[rgba(186,230,253,0.16)] text-[11px] font-medium tracking-tight text-[#F8FAFC] shadow-lg truncate transition-all duration-200 ${
          labels.showLeft ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
        }`}
      >
        {labels.leftLabel}
      </div>

      <div
        data-testid="split-compare-label-right"
        className={`pointer-events-none absolute right-3 sm:right-5 ${topOffsetClass} z-10 max-w-[38%] px-2.5 py-1 rounded-lg bg-[#070E1D]/78 backdrop-blur-md border border-[rgba(56,189,248,0.28)] text-[11px] font-medium tracking-tight text-[#BAE6FD] shadow-lg truncate transition-all duration-200 ${
          labels.showRight ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
        }`}
      >
        {labels.rightLabel}
      </div>

      {/* Compact Top-Center Control Strip (Swap / Center 50% / Exit Split) */}
      <div
        data-no-gesture="true"
        onClick={(e) => e.stopPropagation()}
        className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 ${topOffsetClass} z-10 inline-flex items-center gap-1 rounded-xl bg-[#070E1D]/82 backdrop-blur-xl border border-[rgba(186,230,253,0.18)] p-1 shadow-[0_12px_32px_rgba(3,7,18,0.7)] transition-all duration-200`}
      >
        <button
          type="button"
          data-testid="split-compare-swap-btn"
          onClick={onToggleSwap}
          aria-label="Swap Original and Enhanced sides"
          title="Swap sides"
          className="min-h-[32px] px-2.5 rounded-lg hover:bg-[#38BDF8]/15 text-[11px] font-medium text-[#E2E8F0] hover:text-[#BAE6FD] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="hidden sm:inline">Swap</span>
        </button>

        <span
          aria-hidden="true"
          className="h-4 w-px bg-[rgba(186,230,253,0.14)]"
        />

        <button
          type="button"
          data-testid="split-compare-center-btn"
          onClick={() => onSplitPctChange(SPLIT_COMPARE_DEFAULT_PCT)}
          aria-label="Reset split divider to 50 percent"
          title="Reset to 50%"
          className="min-h-[32px] px-2 rounded-lg hover:bg-[#38BDF8]/15 text-[11px] font-mono tabular-nums text-[#BAE6FD] transition-colors whitespace-nowrap"
        >
          {Math.round(splitPct)}%
        </button>

        {!hasEnhancement && (
          <span className="hidden md:inline text-[11px] text-[#94A3B8] px-1.5 whitespace-nowrap">
            Pick a shader or preset to preview
          </span>
        )}

        <span
          aria-hidden="true"
          className="h-4 w-px bg-[rgba(186,230,253,0.14)]"
        />

        <button
          type="button"
          data-testid="split-compare-exit-btn"
          onClick={onClose}
          aria-label="Exit split-screen compare"
          title="Exit split view (Esc)"
          className="min-h-[32px] px-2 rounded-lg hover:bg-rose-500/20 text-[11px] font-medium text-[#CBD5E1] hover:text-rose-200 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Exit</span>
        </button>
      </div>

      {/* Vertical Wipe Line + Tactile Accessible Drag Handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Before and after comparison split"
        aria-valuemin={SPLIT_COMPARE_MIN_PCT}
        aria-valuemax={SPLIT_COMPARE_MAX_PCT}
        aria-valuenow={Math.round(splitPct)}
        aria-valuetext={`${Math.round(splitPct)} percent ${swapped ? enhancementSummary : 'Original'}`}
        data-testid="split-compare-handle"
        data-dragging={dragging ? 'true' : 'false'}
        data-no-gesture="true"
        style={{ left: `${splitPct}%` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onSplitPctChange(SPLIT_COMPARE_DEFAULT_PCT);
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="pointer-events-auto absolute inset-y-0 -translate-x-1/2 w-11 flex items-center justify-center cursor-ew-resize touch-none group focus-visible:!outline-none"
      >
        {/* Crisp 1.5px divider hairline with contrast shadow for both dark & bright frames */}
        <div
          aria-hidden="true"
          className={`h-full w-[2px] transition-colors duration-150 shadow-[0_0_12px_rgba(3,7,18,0.9)] ${
            dragging
              ? 'bg-[#BAE6FD] shadow-[0_0_18px_rgba(56,189,248,0.8)]'
              : 'bg-[#38BDF8]/90 group-hover:bg-[#BAE6FD]'
          }`}
        />

        {/* Tactile 44×44 Frosted Circular Grab Handle */}
        <div
          aria-hidden="true"
          className={`absolute top-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center bg-[#070E1D]/86 backdrop-blur-xl border transition-all duration-150 shadow-[0_8px_28px_rgba(3,7,18,0.85)] ${
            dragging
              ? 'scale-105 border-[#BAE6FD] text-[#BAE6FD] ring-2 ring-[#38BDF8]/45'
              : 'border-[#38BDF8]/65 text-[#E2E8F0] group-hover:scale-105 group-hover:border-[#BAE6FD] group-focus-visible:ring-2 group-focus-visible:ring-[#38BDF8]'
          }`}
        >
          <GripVertical className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
};

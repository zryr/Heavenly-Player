import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { computeMagnifierSample, type Rect2D } from '../lib/magnifierLogic';
import type { VideoFitMode } from '../types/player';

interface MagnifierLensProps {
  enabled: boolean;
  strength: number; // 1.5 to 4.0
  diameter: number; // 110 to 280 px
  showBorder: boolean;
  touchMode: boolean;
  pointerPos: { x: number; y: number } | null;
  stageEl: HTMLDivElement | null;
  fitMode: VideoFitMode;
  zoomAmount: number;
  rotationDeg: 0 | 90 | 180 | 270;
  /** CSS filter to mirror on raw source frames when WebGL2 Anime4K isn't baking color/gamma. */
  videoFilterCss: string;
  /** True when the sampled source canvas already includes color/gamma (WebGL2 Anime4K active). */
  sourceIncludesColor: boolean;
  getSource: () => HTMLVideoElement | HTMLCanvasElement | null;
  onTouchPointerChange?: (pos: { x: number; y: number } | null) => void;
  onDismiss: () => void;
}

/**
 * Accurate cursor-following (and explicit touch-mode) magnifier lens:
 * - Samples strictly from the single active displayed video/canvas frame & clock.
 * - Accounts for visible video rect, Fit/Fill/Stretch/Zoom, rotation, letterbox bars, DPR, resize & fullscreen.
 * - Sits at z-15: strictly above the video & subtitles, strictly below player chrome (z-20 / z-25).
 * - Hides cleanly outside the visible picture and clamps sample coordinates without blank pixels or jumps.
 */
export const MagnifierLens: React.FC<MagnifierLensProps> = ({
  enabled,
  strength,
  diameter,
  showBorder,
  touchMode,
  pointerPos,
  stageEl,
  fitMode,
  zoomAmount,
  rotationDeg,
  videoFilterCss,
  sourceIncludesColor,
  getSource,
  onTouchPointerChange,
  onDismiss,
}) => {
  const lensCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [measuredStage, setMeasuredStage] = useState<Rect2D | null>(null);
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const touchDraggingRef = useRef(false);
  const pointerPosRef = useRef(pointerPos);
  const sourceDimsRef = useRef(sourceDims);
  const getSourceRef = useRef(getSource);

  pointerPosRef.current = pointerPos;
  sourceDimsRef.current = sourceDims;
  getSourceRef.current = getSource;

  // Keep stage geometry fresh across window resize, orientation change, and fullscreen transitions
  useEffect(() => {
    if (!enabled || !stageEl) {
      setMeasuredStage(null);
      return;
    }

    const measure = () => {
      const r = stageEl.getBoundingClientRect();
      setMeasuredStage({ left: r.left, top: r.top, width: r.width, height: r.height });
    };

    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(stageEl);
    window.addEventListener('resize', measure);
    document.addEventListener('fullscreenchange', measure);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('fullscreenchange', measure);
    };
  }, [enabled, stageEl]);

  const samplePlan = useMemo(() => {
    if (!enabled || !pointerPos || !measuredStage || sourceDims.w <= 0 || sourceDims.h <= 0) {
      return null;
    }
    return computeMagnifierSample({
      pointerX: pointerPos.x,
      pointerY: pointerPos.y,
      stageRect: measuredStage,
      sourceWidth: sourceDims.w,
      sourceHeight: sourceDims.h,
      fitMode,
      zoomAmount,
      strength,
      lensDiameter: diameter,
      rotationDeg,
    });
  }, [
    enabled,
    pointerPos,
    measuredStage,
    sourceDims.w,
    sourceDims.h,
    fitMode,
    zoomAmount,
    strength,
    diameter,
    rotationDeg,
  ]);

  // Continuous live frame sampler bound to active video/canvas (no second decoder!)
  useEffect(() => {
    if (!enabled || !stageEl) return;
    let rafId = 0;

    const draw = () => {
      rafId = requestAnimationFrame(draw);
      const src = getSourceRef.current();
      if (!src) return;

      const srcW = src instanceof HTMLVideoElement ? src.videoWidth : src.width;
      const srcH = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
      if (srcW <= 0 || srcH <= 0) return;

      if (srcW !== sourceDimsRef.current.w || srcH !== sourceDimsRef.current.h) {
        const nextDims = { w: srcW, h: srcH };
        sourceDimsRef.current = nextDims;
        setSourceDims(nextDims);
      }

      const currentPointer = pointerPosRef.current;
      if (!currentPointer) return;

      // Read live bounding rect directly in rAF so fullscreen/scroll/resize never desyncs by even 1 frame
      const rect = stageEl.getBoundingClientRect();
      const plan = computeMagnifierSample({
        pointerX: currentPointer.x,
        pointerY: currentPointer.y,
        stageRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        sourceWidth: srcW,
        sourceHeight: srcH,
        fitMode,
        zoomAmount,
        strength,
        lensDiameter: diameter,
        rotationDeg,
      });

      const dest = lensCanvasRef.current;
      if (!dest || !plan.visible) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pxSize = Math.max(1, Math.round(plan.lensDiameter * dpr));
      if (dest.width !== pxSize || dest.height !== pxSize) {
        dest.width = pxSize;
        dest.height = pxSize;
      }

      const ctx = dest.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.clearRect(0, 0, pxSize, pxSize);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // Mirror active rotation so the magnified pixels always match the displayed orientation
      if (rotationDeg !== 0) {
        ctx.translate(pxSize / 2, pxSize / 2);
        ctx.rotate((rotationDeg * Math.PI) / 180);
        ctx.translate(-pxSize / 2, -pxSize / 2);
      }

      try {
        ctx.drawImage(src, plan.sx, plan.sy, plan.sw, plan.sh, 0, 0, pxSize, pxSize);
      } catch {
        // Ignore transitional frame state while seeking/switching
      }
      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    enabled,
    stageEl,
    fitMode,
    zoomAmount,
    strength,
    diameter,
    rotationDeg,
  ]);

  if (!enabled) return null;

  return (
    <>
      {/* Explicit Touch Lens capture layer (only mounted when touchMode is explicitly enabled,
          so normal touch hold-to-speed and swipe gestures are never disturbed) */}
      {touchMode && (
        <div
          data-testid="magnifier-touch-surface"
          data-no-gesture="true"
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse') return;
            touchDraggingRef.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            onTouchPointerChange?.({ x: e.clientX, y: e.clientY });
          }}
          onPointerMove={(e) => {
            if (!touchDraggingRef.current) return;
            onTouchPointerChange?.({ x: e.clientX, y: e.clientY });
          }}
          onPointerUp={() => {
            touchDraggingRef.current = false;
          }}
          onPointerCancel={() => {
            touchDraggingRef.current = false;
          }}
          className="absolute inset-0 z-14 touch-none"
        />
      )}

      {/* Subtle status & dismiss chip (sits below top bar buttons, clears immediately on Dismiss) */}
      <div
        data-no-gesture="true"
        className="absolute top-16 left-1/2 -translate-x-1/2 z-25 flex items-center gap-2 rounded-lg bg-[#0F172A]/92 backdrop-blur-md border border-[rgba(186,230,253,0.18)] px-3 py-1 text-xs text-[#F8FAFC] shadow-lg"
      >
        <span className="font-mono tabular-nums text-[#38BDF8] font-medium">
          {strength.toFixed(1)}×
        </span>
        <span className="text-[#CBD5E1]">
          {touchMode ? 'Touch lens — drag on video' : 'Magnifier'}
        </span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Turn off magnifier"
          className="ml-1 min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#38BDF8]/20 text-xs font-medium text-[#F8FAFC] inline-flex items-center gap-1 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
          Off
        </button>
      </div>

      {/* The Magnifier Lens itself: strictly z-15 (above video/libass, below z-20/z-25 player chrome) */}
      {samplePlan && samplePlan.visible && (
        <div
          aria-hidden="true"
          data-testid="magnifier-lens"
          data-clamped-edge={samplePlan.clampedEdge ? 'true' : 'false'}
          data-norm-x={samplePlan.normX.toFixed(4)}
          data-norm-y={samplePlan.normY.toFixed(4)}
          style={{
            width: samplePlan.lensDiameter,
            height: samplePlan.lensDiameter,
            left: samplePlan.lensLeft,
            top: samplePlan.lensTop,
          }}
          className={`pointer-events-none absolute z-15 rounded-full overflow-hidden bg-[#030712] shadow-2xl shadow-black/75 ${
            showBorder
              ? 'ring-2 ring-[#38BDF8]/85 shadow-[0_0_0_1px_rgba(3,7,18,0.85)]'
              : 'ring-1 ring-white/10'
          }`}
        >
          <canvas
            ref={lensCanvasRef}
            data-testid="magnifier-canvas"
            style={{
              filter: sourceIncludesColor ? 'none' : videoFilterCss,
            }}
            className="w-full h-full block"
          />
          {/* Subtle crosshair dot at the exact sampled cursor coordinate */}
          <div
            style={{
              left: samplePlan.reticleX,
              top: samplePlan.reticleY,
            }}
            className="absolute -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#BAE6FD]/85 ring-1 ring-[#030712]/80"
          />
        </div>
      )}
    </>
  );
};

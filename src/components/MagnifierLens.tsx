import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { computeMagnifierSample, type Rect2D } from '../lib/magnifierLogic';
import type { VideoFitMode } from '../types/player';

const POSITION_KEY = 'hp_lens_position_v1';
const clamp = (n: number) => Math.max(0, Math.min(1, n));

function LensWidget({ active, strength, onToggle }: {
  active: boolean;
  strength: number;
  onToggle: () => void;
}) {
  const [pos, setPos] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(POSITION_KEY) || 'null');
      if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) {
        return { x: clamp(saved.x), y: clamp(saved.y) };
      }
    } catch { /* Private browsing can disable storage. */ }
    return { x: 0.92, y: 0.23 };
  });
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppress = useRef(false);
  return (
    <div className="absolute inset-3 z-40 pointer-events-none">
      <button
        type="button"
        data-no-gesture="true"
        data-testid="magnifier-widget"
        aria-label="Magnifier"
        aria-pressed={active}
        title="Toggle magnifier · Drag to move · Right-click the video to toggle"
        className={`absolute pointer-events-auto touch-none select-none cursor-grab active:cursor-grabbing flex gap-1.5 items-center justify-center min-w-[88px] h-11 rounded-full border bg-[#030712]/55 text-xs font-medium opacity-50 hover:opacity-100 focus-visible:opacity-100 active:opacity-100 transition-opacity ${active ? 'text-[#7DD3FC] border-[#38BDF8]/80' : 'text-white border-white/30'}`}
        style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, transform: `translate(${-100 * pos.x}%, ${-100 * pos.y}%)` }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
          suppress.current = false;
        }}
        onPointerMove={(e) => {
          e.stopPropagation();
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
          d.moved = suppress.current = true;
          const el = e.currentTarget;
          const dx = (e.clientX - d.x) / Math.max(1, el.parentElement!.clientWidth - el.offsetWidth);
          const dy = (e.clientY - d.y) / Math.max(1, el.parentElement!.clientHeight - el.offsetHeight);
          d.x = e.clientX;
          d.y = e.clientY;
          setPos(p => ({ x: clamp(p.x + dx), y: clamp(p.y + dy) }));
        }}
        onLostPointerCapture={() => {
          if (drag.current?.moved) {
            try { localStorage.setItem(POSITION_KEY, JSON.stringify(pos)); } catch { /* Session only */ }
          }
          drag.current = null;
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!suppress.current || e.detail === 0) onToggle();
          suppress.current = false;
        }}
      >
        <Search className="w-4 h-4" />{active ? `${strength.toFixed(1)}×` : 'Off'}
      </button>
    </div>
  );
}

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
  showWidget: boolean;
  onToggle: () => void;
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
  showWidget,
  onToggle,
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

  if (!enabled && !showWidget) return null;

  return (
    <>
      {/* Explicit Touch Lens capture layer (only mounted when touchMode is explicitly enabled,
          so normal touch hold-to-speed and swipe gestures are never disturbed) */}
      {enabled && touchMode && (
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

      {showWidget && <LensWidget active={enabled} strength={strength} onToggle={onToggle} />}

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

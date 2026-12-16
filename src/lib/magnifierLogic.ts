import type { VideoFitMode } from '../types/player';

export interface Rect2D {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface DisplayedVideoGeometry {
  /** Full rendered picture rect in viewport CSS pixels (may exceed container in Fill or Zoom). */
  contentRect: Rect2D;
  /** Visible portion of the picture clipped to the stage container (excludes letterbox/pillarbox). */
  visibleRect: Rect2D;
  /** Effective source pixel dimensions accounting for 90/270 rotation. */
  orientedSourceWidth: number;
  orientedSourceHeight: number;
}

export interface MagnifierSamplePlan {
  visible: boolean;
  /** Lens top-left position relative to the stage container in CSS pixels. */
  lensLeft: number;
  lensTop: number;
  lensDiameter: number;
  /** Source rectangle in unrotated video/canvas pixels to sample via drawImage(). */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  /** True if the sample window had to be clamped at an edge (lens still stays centered & blank-free). */
  clampedEdge: boolean;
  /** Normalized cursor position within the source frame [0, 1]. */
  normX: number;
  normY: number;
  /** Target cursor offset inside the lens canvas [0..lensDiameter] (stays at center except near extreme edge clamp). */
  reticleX: number;
  reticleY: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function intersectRects(a: Rect2D, b: Rect2D): Rect2D {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

/**
 * Computes the exact CSS-pixel rectangle of the rendered video content inside `stageRect`,
 * accounting for Fit (`object-contain`), Fill (`object-cover`), Stretch (`object-fill`),
 * Zoom (`object-contain` scaled around center by `zoomAmount`), and 90°/180°/270° rotation.
 */
export function computeDisplayedVideoRect(
  stageRect: Rect2D,
  sourceWidth: number,
  sourceHeight: number,
  fitMode: VideoFitMode,
  zoomAmount: number,
  rotationDeg: 0 | 90 | 180 | 270 = 0
): DisplayedVideoGeometry {
  const swapped = rotationDeg === 90 || rotationDeg === 270;
  const orientedW = Math.max(1, swapped ? sourceHeight : sourceWidth);
  const orientedH = Math.max(1, swapped ? sourceWidth : sourceHeight);

  const stageW = Math.max(1, stageRect.width);
  const stageH = Math.max(1, stageRect.height);
  const videoAspect = orientedW / orientedH;
  const stageAspect = stageW / stageH;

  let baseW = stageW;
  let baseH = stageH;

  if (fitMode === 'stretch') {
    baseW = stageW;
    baseH = stageH;
  } else if (fitMode === 'fill') {
    if (videoAspect > stageAspect) {
      baseH = stageH;
      baseW = stageH * videoAspect;
    } else {
      baseW = stageW;
      baseH = stageW / videoAspect;
    }
  } else {
    // 'fit' or 'zoom' base box is object-contain
    if (videoAspect > stageAspect) {
      baseW = stageW;
      baseH = stageW / videoAspect;
    } else {
      baseH = stageH;
      baseW = stageH * videoAspect;
    }
  }

  const effectiveScale = fitMode === 'zoom' ? Math.max(1, zoomAmount) : 1;
  const finalW = baseW * effectiveScale;
  const finalH = baseH * effectiveScale;

  const contentRect: Rect2D = {
    left: stageRect.left + (stageW - finalW) / 2,
    top: stageRect.top + (stageH - finalH) / 2,
    width: finalW,
    height: finalH,
  };

  const visibleRect = intersectRects(contentRect, stageRect);

  return {
    contentRect,
    visibleRect,
    orientedSourceWidth: orientedW,
    orientedSourceHeight: orientedH,
  };
}

/**
 * Maps a display-space normalized point (u, v) after CSS rotation back into unrotated
 * source texture normalized coordinates (su, sv).
 */
export function unrotateNormalizedPoint(
  u: number,
  v: number,
  rotationDeg: 0 | 90 | 180 | 270
): { su: number; sv: number } {
  switch (rotationDeg) {
    case 90:
      return { su: v, sv: 1 - u };
    case 180:
      return { su: 1 - u, sv: 1 - v };
    case 270:
      return { su: 1 - v, sv: u };
    case 0:
    default:
      return { su: u, sv: v };
  }
}

/**
 * Computes the exact magnifier lens placement and source sampling rectangle.
 *
 * Guarantees:
 * - Hides the lens (`visible: false`) whenever the pointer is outside the visible video picture
 *   (e.g. over black letterbox/pillarbox bars or outside the stage).
 * - Samples the exact pixels under the cursor regardless of Fit, Fill, Stretch, Zoom, or resize.
 * - Preserves true 1:1 display aspect ratio in the lens (magnification independent of full-frame zoom).
 * - Clamps sample coordinates strictly inside `[0, sourceWidth] x [0, sourceHeight]` so zero blank
 *   pixels are pulled in at corners or edges.
 * - Keeps the lens strictly within the visible video frame without jumping.
 */
export function computeMagnifierSample(params: {
  pointerX: number;
  pointerY: number;
  stageRect: Rect2D;
  sourceWidth: number;
  sourceHeight: number;
  fitMode: VideoFitMode;
  zoomAmount: number;
  strength: number;
  lensDiameter: number;
  rotationDeg?: 0 | 90 | 180 | 270;
}): MagnifierSamplePlan {
  const {
    pointerX,
    pointerY,
    stageRect,
    sourceWidth,
    sourceHeight,
    fitMode,
    zoomAmount,
    strength,
    lensDiameter,
    rotationDeg = 0,
  } = params;

  const hidden: MagnifierSamplePlan = {
    visible: false,
    lensLeft: 0,
    lensTop: 0,
    lensDiameter,
    sx: 0,
    sy: 0,
    sw: 0,
    sh: 0,
    clampedEdge: false,
    normX: 0,
    normY: 0,
    reticleX: lensDiameter / 2,
    reticleY: lensDiameter / 2,
  };

  if (sourceWidth <= 0 || sourceHeight <= 0 || stageRect.width <= 0 || stageRect.height <= 0) {
    return hidden;
  }

  const geom = computeDisplayedVideoRect(
    stageRect,
    sourceWidth,
    sourceHeight,
    fitMode,
    zoomAmount,
    rotationDeg
  );

  const { contentRect, visibleRect } = geom;
  if (visibleRect.width < 4 || visibleRect.height < 4) {
    return hidden;
  }

  // Strictly hide outside the actual visible video picture (including letterbox/pillarbox bars)
  if (
    pointerX < visibleRect.left ||
    pointerX > visibleRect.left + visibleRect.width ||
    pointerY < visibleRect.top ||
    pointerY > visibleRect.top + visibleRect.height
  ) {
    return hidden;
  }

  const safeStrength = clamp(strength, 1.25, 6);
  const safeDiameter = clamp(lensDiameter, 80, Math.min(340, Math.min(visibleRect.width, visibleRect.height)));

  // Normalized position inside the full displayed video rectangle [0, 1]
  const u = clamp((pointerX - contentRect.left) / contentRect.width, 0, 1);
  const v = clamp((pointerY - contentRect.top) / contentRect.height, 0, 1);
  const { su, sv } = unrotateNormalizedPoint(u, v, rotationDeg);

  // Convert lens diameter (in CSS px) divided by magnification strength into source pixels.
  // Because contentRect already includes zoomAmount, dividing by contentRect dimensions makes
  // the magnifier sample strictly `strength` times the currently displayed image pixels!
  const swapped = rotationDeg === 90 || rotationDeg === 270;
  const cssSampleSize = safeDiameter / safeStrength;
  const srcPerCssX = (swapped ? sourceHeight : sourceWidth) / contentRect.width;
  const srcPerCssY = (swapped ? sourceWidth : sourceHeight) / contentRect.height;

  const rawSw = swapped ? cssSampleSize * srcPerCssY : cssSampleSize * srcPerCssX;
  const rawSh = swapped ? cssSampleSize * srcPerCssX : cssSampleSize * srcPerCssY;

  const sw = clamp(rawSw, 1, sourceWidth);
  const sh = clamp(rawSh, 1, sourceHeight);

  const idealSx = su * sourceWidth - sw / 2;
  const idealSy = sv * sourceHeight - sh / 2;
  const sx = clamp(idealSx, 0, Math.max(0, sourceWidth - sw));
  const sy = clamp(idealSy, 0, Math.max(0, sourceHeight - sh));

  const clampedEdge = Math.abs(sx - idealSx) > 0.01 || Math.abs(sy - idealSy) > 0.01;

  // Position the lens centered on the cursor, clamped cleanly inside visibleRect so it stays in frame
  const relVisLeft = visibleRect.left - stageRect.left;
  const relVisTop = visibleRect.top - stageRect.top;
  const relPointerX = pointerX - stageRect.left;
  const relPointerY = pointerY - stageRect.top;

  const minLeft = relVisLeft;
  const maxLeft = Math.max(minLeft, relVisLeft + visibleRect.width - safeDiameter);
  const minTop = relVisTop;
  const maxTop = Math.max(minTop, relVisTop + visibleRect.height - safeDiameter);

  const lensLeft = clamp(relPointerX - safeDiameter / 2, minLeft, maxLeft);
  const lensTop = clamp(relPointerY - safeDiameter / 2, minTop, maxTop);

  // Where the sampled cursor pixel actually lands inside the lens canvas
  const reticleX = clamp(((su * sourceWidth - sx) / sw) * safeDiameter, 0, safeDiameter);
  const reticleY = clamp(((sv * sourceHeight - sy) / sh) * safeDiameter, 0, safeDiameter);

  return {
    visible: true,
    lensLeft,
    lensTop,
    lensDiameter: safeDiameter,
    sx,
    sy,
    sw,
    sh,
    clampedEdge,
    normX: su,
    normY: sv,
    reticleX,
    reticleY,
  };
}

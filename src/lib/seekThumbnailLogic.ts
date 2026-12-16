/**
 * Pure seek-bar thumbnail quantization, aspect-ratio sizing, edge-clamped
 * popover positioning, and bounded LRU cache helpers.
 */

export const DEFAULT_PREVIEW_MAX_WIDTH = 192;
export const DEFAULT_PREVIEW_MAX_HEIGHT = 112;
export const DEFAULT_THUMBNAIL_CACHE_LIMIT = 96;

/**
 * Picks a sensible timestamp quantization bucket step (in seconds) based on
 * total media duration so hover scrubbing hits the in-memory frame cache often
 * while still feeling frame-responsive on short clips.
 */
export function computeThumbnailBucketStep(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 1;
  if (durationSec <= 60) return 1;
  if (durationSec <= 300) return 2;
  if (durationSec <= 1800) return 4;
  return 8;
}

/**
 * Quantizes an arbitrary scrub timestamp into a cache bucket clamped safely
 * inside [0, durationSec - 0.08] so end-of-file seeks never decode a blank black tail frame.
 */
export function quantizeThumbnailTime(timeSec: number, durationSec: number): number {
  if (!Number.isFinite(timeSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  const safeMax = Math.max(0, durationSec - 0.08);
  const clamped = Math.max(0, Math.min(safeMax, timeSec));
  const step = computeThumbnailBucketStep(durationSec);
  const snapped = Math.round(clamped / step) * step;
  return Math.max(0, Math.min(safeMax, Number(snapped.toFixed(2))));
}

/**
 * Preserves the source video's natural aspect ratio (16:9, 4:3, 21:9, 9:16)
 * inside the preview card's maximum bounding box, rounded to even pixels.
 */
export function computeThumbnailDimensions(
  videoWidth: number,
  videoHeight: number,
  maxWidth = DEFAULT_PREVIEW_MAX_WIDTH,
  maxHeight = DEFAULT_PREVIEW_MAX_HEIGHT
): { width: number; height: number } {
  if (
    !Number.isFinite(videoWidth) ||
    !Number.isFinite(videoHeight) ||
    videoWidth <= 0 ||
    videoHeight <= 0
  ) {
    return { width: 192, height: 108 };
  }

  const aspect = videoWidth / videoHeight;
  let width = maxWidth;
  let height = width / aspect;

  if (height > maxHeight) {
    height = maxHeight;
    width = height * aspect;
  }

  const evenWidth = Math.max(88, Math.min(maxWidth, Math.round(width / 2) * 2));
  const evenHeight = Math.max(64, Math.min(maxHeight, Math.round(height / 2) * 2));
  return { width: evenWidth, height: evenHeight };
}

/**
 * Computes the clamped center X coordinate (`leftPx`) for the floating seek-bar
 * preview card so it never clips off the left or right edge of the timeline,
 * plus `caretOffsetPx` (relative to the card's center) so the downward pointer
 * caret stays locked onto the exact cursor position.
 */
export function computePreviewCardPosition(
  hoverPct: number,
  trackWidthPx: number,
  cardWidthPx: number,
  edgePaddingPx = 4
): { leftPx: number; caretOffsetPx: number } {
  const safeTrack = Math.max(1, Number.isFinite(trackWidthPx) ? trackWidthPx : 1);
  const safeCard = Math.max(1, Number.isFinite(cardWidthPx) ? cardWidthPx : 192);
  const clampedPct = Math.max(0, Math.min(100, Number.isFinite(hoverPct) ? hoverPct : 0));
  const rawX = (clampedPct / 100) * safeTrack;

  const halfCard = safeCard / 2;
  if (safeTrack <= safeCard + edgePaddingPx * 2) {
    const center = safeTrack / 2;
    const maxCaret = Math.max(0, halfCard - 14);
    const caretOffsetPx = Math.max(-maxCaret, Math.min(maxCaret, rawX - center));
    return { leftPx: center, caretOffsetPx };
  }

  const minCenter = halfCard + edgePaddingPx;
  const maxCenter = safeTrack - halfCard - edgePaddingPx;
  const leftPx = Math.max(minCenter, Math.min(maxCenter, rawX));
  const maxCaret = Math.max(0, halfCard - 14);
  const caretOffsetPx = Math.max(-maxCaret, Math.min(maxCaret, rawX - leftPx));

  return {
    leftPx: Number(leftPx.toFixed(1)),
    caretOffsetPx: Number(caretOffsetPx.toFixed(1)),
  };
}

/**
 * Finds the closest cached thumbnail frame within `maxDistanceSec` so rapid
 * pointer scrubbing displays a smooth nearby frame immediately without flicker
 * while the exact bucket decodes.
 */
export function findNearestCachedThumbnail(
  cache: Map<number, string>,
  targetSec: number,
  maxDistanceSec: number
): { bucketSec: number; dataUrl: string; exact: boolean } | null {
  if (cache.size === 0 || !Number.isFinite(targetSec)) return null;

  const exactHit = cache.get(targetSec);
  if (exactHit) {
    return { bucketSec: targetSec, dataUrl: exactHit, exact: true };
  }

  let bestBucket: number | null = null;
  let bestDist = Infinity;
  let bestUrl: string | null = null;

  for (const [bucketSec, dataUrl] of cache.entries()) {
    const dist = Math.abs(bucketSec - targetSec);
    if (dist <= maxDistanceSec && dist < bestDist) {
      bestDist = dist;
      bestBucket = bucketSec;
      bestUrl = dataUrl;
    }
  }

  if (bestBucket !== null && bestUrl !== null) {
    return { bucketSec: bestBucket, dataUrl: bestUrl, exact: false };
  }
  return null;
}

/**
 * Bounded LRU eviction using Map insertion order.
 */
export function evictLruEntries<K, V>(cache: Map<K, V>, maxEntries = DEFAULT_THUMBNAIL_CACHE_LIMIT): void {
  const limit = Math.max(1, maxEntries);
  while (cache.size > limit) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

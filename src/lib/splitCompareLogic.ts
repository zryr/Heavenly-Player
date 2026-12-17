import { BUILT_IN_VISUAL_PRESETS, NEUTRAL_COLOR_VALUES } from './colorPresetLogic';
import type {
  Anime4KMode,
  Anime4KQuality,
  CustomVisualPreset,
  VideoColorSettings,
} from '../types/player';

export const SPLIT_COMPARE_MIN_PCT = 5;
export const SPLIT_COMPARE_MAX_PCT = 95;
export const SPLIT_COMPARE_DEFAULT_PCT = 50;
export const SPLIT_LABEL_HIDE_EDGE_PCT = 16;

export interface SplitCompareSideLabels {
  leftLabel: string;
  rightLabel: string;
  showLeft: boolean;
  showRight: boolean;
}

/**
 * Clamps a split-screen divider percentage to safe visual bounds [5%, 95%].
 */
export function clampSplitPositionPct(pct: number): number {
  if (!Number.isFinite(pct)) return SPLIT_COMPARE_DEFAULT_PCT;
  return Math.max(SPLIT_COMPARE_MIN_PCT, Math.min(SPLIT_COMPARE_MAX_PCT, pct));
}

/**
 * Steps the split divider percentage cleanly (e.g. keyboard arrows ±2% / Shift ±10%).
 */
export function stepSplitPositionPct(currentPct: number, deltaPct: number): number {
  const safeCurrent = clampSplitPositionPct(currentPct);
  if (!Number.isFinite(deltaPct)) return safeCurrent;
  return Math.round(clampSplitPositionPct(safeCurrent + deltaPct) * 10) / 10;
}

/**
 * Converts a horizontal client pointer coordinate inside a stage rect to a clamped split %.
 */
export function computeSplitPointerPct(
  clientX: number,
  rectLeft: number,
  rectWidth: number
): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(rectLeft) || rectWidth <= 0) {
    return SPLIT_COMPARE_DEFAULT_PCT;
  }
  const rawPct = ((clientX - rectLeft) / rectWidth) * 100;
  return Math.round(clampSplitPositionPct(rawPct) * 10) / 10;
}

/**
 * Computes the CSS `clip-path` inset for the raw unfiltered video canvas.
 * - Normal (swapped=false): Left side [0% .. splitPct%] shows Original; Right shows Enhanced.
 * - Swapped (swapped=true): Right side [splitPct% .. 100%] shows Original; Left shows Enhanced.
 */
export function computeSplitRawClipPath(splitPct: number, swapped: boolean): string {
  const safe = clampSplitPositionPct(splitPct);
  if (swapped) {
    return `inset(0 0 0 ${safe.toFixed(2)}%)`;
  }
  const rightInset = Math.max(0, 100 - safe);
  return `inset(0 ${rightInset.toFixed(2)}% 0 0)`;
}

/**
 * Returns true if any visual enhancement (Anime4K shader or non-neutral color/gamma adjustment)
 * is currently active.
 */
export function hasActiveVisualEnhancement(
  anime4kMode: Anime4KMode,
  color: VideoColorSettings
): boolean {
  if (anime4kMode !== 'off') return true;
  const eps = 0.005;
  return (
    Math.abs(color.brightness - NEUTRAL_COLOR_VALUES.brightness) > eps ||
    Math.abs(color.contrast - NEUTRAL_COLOR_VALUES.contrast) > eps ||
    Math.abs(color.saturation - NEUTRAL_COLOR_VALUES.saturation) > eps ||
    Math.abs(color.gamma - NEUTRAL_COLOR_VALUES.gamma) > eps ||
    Math.abs(color.warmth - NEUTRAL_COLOR_VALUES.warmth) > 0.25 ||
    Math.abs(color.hue - NEUTRAL_COLOR_VALUES.hue) > 0.25
  );
}

/**
 * Builds a concise human-readable label for the enhanced half of the split compare view.
 */
export function formatSplitEnhancementSummary(
  anime4kMode: Anime4KMode,
  anime4kQuality: Anime4KQuality,
  color: VideoColorSettings,
  customPresets: CustomVisualPreset[] = []
): string {
  const parts: string[] = [];

  if (anime4kMode === 'lite') {
    parts.push('Lite');
  } else if (anime4kMode !== 'off') {
    parts.push(`Anime4K ${anime4kMode}${anime4kQuality === 'high' ? ' VL' : ''}`);
  }

  const colorActive = hasActiveVisualEnhancement('off', color);
  if (colorActive) {
    const builtIn = BUILT_IN_VISUAL_PRESETS.find((p) => p.id === color.preset);
    if (builtIn && builtIn.id !== 'neutral') {
      parts.push(builtIn.name);
    } else {
      const custom = customPresets.find((p) => p.id === color.preset);
      parts.push(custom ? custom.name : 'Custom Grade');
    }
  }

  if (parts.length === 0) {
    return 'Enhanced (Neutral)';
  }
  return parts.join(' · ');
}

/**
 * Resolves left/right corner labels and hides either label when the handle approaches its edge
 * so badges never collide with the vertical divider line.
 */
export function getSplitSideLabels(
  splitPct: number,
  swapped: boolean,
  enhancementSummary: string
): SplitCompareSideLabels {
  const safe = clampSplitPositionPct(splitPct);
  const leftLabel = swapped ? enhancementSummary : 'Original';
  const rightLabel = swapped ? 'Original' : enhancementSummary;
  return {
    leftLabel,
    rightLabel,
    showLeft: safe >= SPLIT_LABEL_HIDE_EDGE_PCT,
    showRight: safe <= 100 - SPLIT_LABEL_HIDE_EDGE_PCT,
  };
}

/**
 * Computes normalized [0, 100] progress percentage for the In-Page Mini-Player hairline bar.
 */
export function computeMiniPlayerProgressPct(currentTime: number, duration: number): number {
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(100, (currentTime / duration) * 100));
}

/**
 * Converts a pointer click/drag X inside the Mini-Player seek track into a clamped target time.
 */
export function computeMiniPlayerSeekTime(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  duration: number
): number {
  if (
    !Number.isFinite(clientX) ||
    !Number.isFinite(rectLeft) ||
    rectWidth <= 0 ||
    !Number.isFinite(duration) ||
    duration <= 0
  ) {
    return 0;
  }
  const ratio = Math.max(0, Math.min(1, (clientX - rectLeft) / rectWidth));
  return ratio * duration;
}

/**
 * Resolves a keyboard slider seek action for the In-Page Mini-Player progress scrubber.
 * Returns `null` if the key is unrelated or duration is non-positive so normal navigation continues.
 */
export function computeMiniPlayerKeyboardSeekTime(input: {
  currentTime: number;
  duration: number;
  key: string;
  shiftKey?: boolean;
}): number | null {
  if (!Number.isFinite(input.duration) || input.duration <= 0) {
    return null;
  }
  const safeCurrent = Number.isFinite(input.currentTime)
    ? Math.max(0, Math.min(input.duration, input.currentTime))
    : 0;
  const step = input.shiftKey ? 15 : 5;

  switch (input.key) {
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(input.duration, safeCurrent + step);
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(0, safeCurrent - step);
    case 'Home':
      return 0;
    case 'End':
      return input.duration;
    default:
      return null;
  }
}

/**
 * Determines whether the In-Page Mini-Player overlay controls should be visibly surfaced.
 * Keeps controls hidden during uninterrupted hover-free playback so the small video frame stays clear.
 */
export function shouldShowMiniPlayerControls(input: {
  isPlaying: boolean;
  isHovered: boolean;
  isFocused: boolean;
}): boolean {
  if (!input.isPlaying) return true;
  return input.isHovered || input.isFocused;
}

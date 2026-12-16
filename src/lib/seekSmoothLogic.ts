/**
 * Pure frame-rate-independent exponential damping helpers for smooth SeekBar
 * thumb and progress-fill transitions during mouse/touch scrubbing and seek jumps.
 */

export type SmoothSeekMode = 'scrub' | 'jump' | 'playback';

/** Time constant (ms) while dragging: slight, natural trailing follow behind mouse/touch. */
export const SEEK_SCRUB_TAU_MS = 48;

/** Time constant (ms) for discrete click/keyboard/bookmark seeks. */
export const SEEK_JUMP_TAU_MS = 62;

/** Minimum percentage delta treated as a discrete seek jump during playback. */
export const SEEK_JUMP_DETECT_PCT = 2.5;

/** Convergence threshold (%) at which animation snaps cleanly and stops rAF. */
export const SEEK_SETTLE_EPSILON_PCT = 0.04;

export function clampProgressPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, pct));
}

export function shouldTreatDeltaAsSeekJump(prevPct: number, nextPct: number): boolean {
  if (!Number.isFinite(prevPct) || !Number.isFinite(nextPct)) return false;
  return Math.abs(nextPct - prevPct) >= SEEK_JUMP_DETECT_PCT;
}

/**
 * Advances the visual progress percentage toward `targetPct` using frame-rate-independent
 * critically-damped exponential interpolation. Returns `{ value, settled }` so callers
 * can terminate their `requestAnimationFrame` loop as soon as motion settles.
 */
export function stepSmoothSeekPercent(
  currentPct: number,
  targetPct: number,
  dtMs: number,
  mode: SmoothSeekMode,
  reducedMotion = false
): { value: number; settled: boolean } {
  const current = clampProgressPct(currentPct);
  const target = clampProgressPct(targetPct);

  if (
    reducedMotion ||
    mode === 'playback' ||
    Math.abs(target - current) <= SEEK_SETTLE_EPSILON_PCT
  ) {
    return { value: target, settled: true };
  }

  const safeDt = Math.max(0, Math.min(100, Number.isFinite(dtMs) ? dtMs : 16.67));
  if (safeDt === 0) {
    return { value: current, settled: false };
  }

  const tau = mode === 'scrub' ? SEEK_SCRUB_TAU_MS : SEEK_JUMP_TAU_MS;
  const alpha = 1 - Math.exp(-safeDt / tau);
  const next = clampProgressPct(current + (target - current) * alpha);

  if (Math.abs(target - next) <= SEEK_SETTLE_EPSILON_PCT) {
    return { value: target, settled: true };
  }

  return { value: next, settled: false };
}

/**
 * Returns true once the media element's `currentTime` has converged close enough to
 * a recently committed seek target so the temporary pending-seek hold can be cleared
 * without causing a backward snap-back flicker.
 */
export function isPendingSeekResolved(
  pendingSec: number,
  currentTimeSec: number,
  toleranceSec = 0.45
): boolean {
  if (!Number.isFinite(pendingSec) || !Number.isFinite(currentTimeSec)) return true;
  return Math.abs(currentTimeSec - pendingSec) <= Math.max(0.05, toleranceSec);
}

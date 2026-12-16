import type { EngineKind } from '../types/player';

export const ALL_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5] as const;

export const HOLD_BOOST_STEPS = [2, 2.5, 3, 4, 5] as const;

/**
 * Returns the real verified playback rate cap for the active engine.
 * - Native HTMLVideoElement supports up to 5× with `preservesPitch = true`.
 * - MoviPlayer 0.4.1's `AudioRenderer.setPlaybackRate()` hard-clamps at 4×
 *   (`Math.max(0.25, Math.min(4, rate))`), so we surface 4× honestly and never show a fake 5×.
 */
export function getEngineMaxPlaybackRate(engine: EngineKind): number {
  return engine === 'movi' ? 4 : 5;
}

export function getSupportedPlaybackRates(engine: EngineKind): number[] {
  const cap = getEngineMaxPlaybackRate(engine);
  return ALL_PLAYBACK_RATES.filter((r) => r <= cap);
}

export function resolvePlaybackRate(
  requested: number,
  engine: EngineKind
): { appliedRate: number; maxRate: number; capped: boolean } {
  const maxRate = getEngineMaxPlaybackRate(engine);
  const clamped = Math.max(0.25, Math.min(maxRate, Number.isFinite(requested) ? requested : 1));
  const rounded = Math.round(clamped * 100) / 100;
  return {
    appliedRate: rounded,
    maxRate,
    capped: requested > maxRate + 0.001,
  };
}

export function stepPlaybackRate(
  current: number,
  direction: 'up' | 'down',
  engine: EngineKind
): number {
  const steps = getSupportedPlaybackRates(engine);
  let idx = steps.findIndex((r) => Math.abs(r - current) < 0.01);
  if (idx === -1) {
    // Find nearest step
    idx = steps.reduce(
      (best, r, i) => (Math.abs(r - current) < Math.abs(steps[best] - current) ? i : best),
      0
    );
  }
  const nextIdx =
    direction === 'up'
      ? Math.min(steps.length - 1, idx + 1)
      : Math.max(0, idx - 1);
  return steps[nextIdx];
}

/**
 * Maps upward drag distance (pixels moved upward after hold-to-speed activates)
 * to temporary boost speeds: 2× -> 2.5× -> 3× -> 4× -> 5× (capped by engine).
 */
export function computeHoldBoostRate(
  upwardDeltaPx: number,
  engine: EngineKind,
  allowDragUp: boolean
): { rate: number; maxRate: number; capped: boolean } {
  const maxRate = getEngineMaxPlaybackRate(engine);
  if (!allowDragUp || upwardDeltaPx <= 24) {
    return { rate: Math.min(2, maxRate), maxRate, capped: 2 > maxRate };
  }
  // Every 42px dragged upward steps up one tier
  const stepIndex = Math.min(
    HOLD_BOOST_STEPS.length - 1,
    Math.floor((upwardDeltaPx - 24) / 42) + 1
  );
  const desired = HOLD_BOOST_STEPS[stepIndex];
  const applied = Math.min(desired, maxRate);
  return {
    rate: applied,
    maxRate,
    capped: desired > maxRate,
  };
}

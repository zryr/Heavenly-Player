export type SleepTimerMode = 'off' | 'timed' | 'end-of-episode';

export type SleepTimerAction = 'pause' | 'stop-home';

export interface SleepTimerOptions {
  action?: SleepTimerAction;
  fadeAudio?: boolean;
}

export interface SleepTimerState {
  mode: SleepTimerMode;
  /** Epoch ms when timed sleep triggers; null when off or end-of-episode. */
  targetEpochMs: number | null;
  /** Preset or custom minutes chosen for display/reference. */
  presetMinutes: number | null;
  /** Total configured duration in seconds for live progress bar rendering. */
  totalDurationSec?: number | null;
  /** What happens when the timer finishes: pause playback or stop session & return home. */
  action?: SleepTimerAction;
  /** Whether to gently fade audio out over the final 5 seconds of a timed countdown. */
  fadeAudio?: boolean;
}

export const SLEEP_TIMER_PRESETS: Array<{ id: string; label: string; minutes: number | 'episode' }> = [
  { id: '15m', label: '15m', minutes: 15 },
  { id: '30m', label: '30m', minutes: 30 },
  { id: '45m', label: '45m', minutes: 45 },
  { id: '60m', label: '60m', minutes: 60 },
  { id: 'episode', label: 'End of ep', minutes: 'episode' },
];

export const SLEEP_FADE_DURATION_SEC = 5;
export const SLEEP_MIN_MINUTES = 1;
export const SLEEP_MAX_MINUTES = 360;

export function normalizeSleepAction(action?: SleepTimerAction | null): SleepTimerAction {
  return action === 'stop-home' ? 'stop-home' : 'pause';
}

export function clampSleepMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 15;
  return Math.max(SLEEP_MIN_MINUTES, Math.min(SLEEP_MAX_MINUTES, Math.round(minutes)));
}

export function createOffSleepTimer(options?: SleepTimerOptions): SleepTimerState {
  return {
    mode: 'off',
    targetEpochMs: null,
    presetMinutes: null,
    totalDurationSec: null,
    action: normalizeSleepAction(options?.action),
    fadeAudio: options?.fadeAudio ?? true,
  };
}

export function createTimedSleepTimer(
  minutes: number,
  nowMs = Date.now(),
  options?: SleepTimerOptions
): SleepTimerState {
  const safeMinutes = clampSleepMinutes(minutes);
  return {
    mode: 'timed',
    targetEpochMs: nowMs + safeMinutes * 60_000,
    presetMinutes: safeMinutes,
    totalDurationSec: safeMinutes * 60,
    action: normalizeSleepAction(options?.action),
    fadeAudio: options?.fadeAudio ?? true,
  };
}

export function createEndOfEpisodeSleepTimer(options?: SleepTimerOptions): SleepTimerState {
  return {
    mode: 'end-of-episode',
    targetEpochMs: null,
    presetMinutes: null,
    totalDurationSec: null,
    action: normalizeSleepAction(options?.action),
    fadeAudio: options?.fadeAudio ?? true,
  };
}

/**
 * Adjusts an active timed sleep timer by `deltaMinutes` (e.g., +5, +15, -5),
 * clamping remaining time cleanly between 1 minute and 360 minutes while preserving
 * the configured completion action and audio fade-out preference.
 */
export function adjustSleepTimerMinutes(
  state: SleepTimerState,
  deltaMinutes: number,
  nowMs = Date.now()
): SleepTimerState {
  if (state.mode !== 'timed' || state.targetEpochMs === null) {
    return state;
  }
  const safeDeltaMs = Number.isFinite(deltaMinutes) ? Math.round(deltaMinutes) * 60_000 : 0;
  const currentRemainingMs = Math.max(0, state.targetEpochMs - nowMs);
  const minMs = SLEEP_MIN_MINUTES * 60_000;
  const maxMs = SLEEP_MAX_MINUTES * 60_000;
  const nextRemainingMs = Math.max(minMs, Math.min(maxMs, currentRemainingMs + safeDeltaMs));
  const nextRemainingSec = Math.ceil(nextRemainingMs / 1000);
  const prevTotalSec = state.totalDurationSec ?? (state.presetMinutes ?? 15) * 60;
  const nextTotalSec = Math.max(prevTotalSec, nextRemainingSec);

  return {
    ...state,
    targetEpochMs: nowMs + nextRemainingMs,
    presetMinutes: Math.max(SLEEP_MIN_MINUTES, Math.round(nextRemainingSec / 60)),
    totalDurationSec: nextTotalSec,
  };
}

/**
 * Updates sleep timer behavior options (`action` / `fadeAudio`) without resetting
 * an active countdown or mode.
 */
export function updateSleepTimerOptions(
  state: SleepTimerState,
  patch: SleepTimerOptions
): SleepTimerState {
  return {
    ...state,
    action: patch.action !== undefined ? normalizeSleepAction(patch.action) : normalizeSleepAction(state.action),
    fadeAudio: patch.fadeAudio !== undefined ? Boolean(patch.fadeAudio) : (state.fadeAudio ?? true),
  };
}

export function getSleepTimerRemainingSec(state: SleepTimerState, nowMs = Date.now()): number | null {
  if (state.mode !== 'timed' || state.targetEpochMs === null) return null;
  return Math.max(0, Math.ceil((state.targetEpochMs - nowMs) / 1000));
}

/**
 * Returns remaining countdown ratio in `[0, 1]` for timed sleep progress bars,
 * or `null` when off or in end-of-episode mode.
 */
export function getSleepTimerProgress(state: SleepTimerState, nowMs = Date.now()): number | null {
  const remainingSec = getSleepTimerRemainingSec(state, nowMs);
  if (remainingSec === null) return null;
  const totalSec = state.totalDurationSec ?? (state.presetMinutes ? state.presetMinutes * 60 : null);
  if (!totalSec || totalSec <= 0) return 0;
  return Math.max(0, Math.min(1, remainingSec / totalSec));
}

export function formatSleepTimerLabel(state: SleepTimerState, nowMs = Date.now()): string | null {
  if (state.mode === 'off') return null;
  if (state.mode === 'end-of-episode') return 'End of ep';
  const remainingSec = getSleepTimerRemainingSec(state, nowMs);
  if (remainingSec === null) return null;
  if (remainingSec <= 59) return `${remainingSec}s`;
  const mins = Math.ceil(remainingSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

/**
 * Formats a precise tabular countdown string (`MM:SS` or `H:MM:SS`) for the
 * Sleep Timer quick-settings readout, or `'End of episode'` / `'Off'`.
 */
export function formatSleepTimerCountdown(state: SleepTimerState, nowMs = Date.now()): string {
  if (state.mode === 'off') return 'Off';
  if (state.mode === 'end-of-episode') return 'End of episode';
  const remainingSec = getSleepTimerRemainingSec(state, nowMs);
  if (remainingSec === null) return 'Off';
  const hrs = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Formats the local wall-clock time when a timed sleep timer is scheduled to fire
 * (e.g., "10:42 PM"), or returns null for non-timed states.
 */
export function formatSleepTriggerClockTime(
  state: SleepTimerState,
  locale?: string
): string | null {
  if (state.mode !== 'timed' || state.targetEpochMs === null) return null;
  const dt = new Date(state.targetEpochMs);
  if (!Number.isFinite(dt.getTime())) return null;
  try {
    return dt.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  } catch {
    const h = String(dt.getHours()).padStart(2, '0');
    const m = String(dt.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }
}

/**
 * Computes smoothly attenuated volume during the final fade-out window (default 5s)
 * before sleep pause so audio never cuts off abruptly.
 */
export function computeSleepFadeVolume(
  baseVolume: number,
  remainingSec: number,
  fadeWindowSec = SLEEP_FADE_DURATION_SEC
): number {
  const clampedBase = Math.max(0, Math.min(1, Number.isFinite(baseVolume) ? baseVolume : 1));
  if (remainingSec <= 0) return 0;
  if (fadeWindowSec <= 0 || remainingSec >= fadeWindowSec) return clampedBase;
  const ratio = remainingSec / fadeWindowSec;
  return Math.round(clampedBase * ratio * 1000) / 1000;
}

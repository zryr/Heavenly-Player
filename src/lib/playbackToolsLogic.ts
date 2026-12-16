import type { EpisodeQueueItem } from '../types/player';

export interface AbLoopState {
  startSec: number | null;
  endSec: number | null;
}

export const EMPTY_AB_LOOP: AbLoopState = { startSec: null, endSec: null };

export const MIN_AB_LOOP_SPAN_SEC = 0.25;
export const DEFAULT_FALLBACK_FPS = 24000 / 1001; // 23.976 fps standard cinema/anime cadence

export type AbLoopPhase = 'off' | 'pending-b' | 'active';

export function getAbLoopPhase(loop: AbLoopState): AbLoopPhase {
  if (loop.startSec === null) return 'off';
  if (loop.endSec === null) return 'pending-b';
  return 'active';
}

function clampTime(sec: number, duration: number): number {
  if (!Number.isFinite(sec)) return 0;
  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(safeDur, sec));
}

/**
 * Sets point A explicitly. If point B already exists and is earlier than or too close to A,
 * clears point B so the user can pick a valid end point cleanly.
 */
export function setAbLoopStart(
  current: AbLoopState,
  timeSec: number,
  duration: number
): AbLoopState {
  const startSec = clampTime(timeSec, duration);
  if (current.endSec !== null && current.endSec - startSec >= MIN_AB_LOOP_SPAN_SEC) {
    return { startSec, endSec: current.endSec };
  }
  return { startSec, endSec: null };
}

/**
 * Sets point B explicitly. If point A was not set yet, defaults A to 0.
 * If B < A, swaps them automatically so the loop range is always ordered [startSec, endSec].
 * Rejects spans narrower than MIN_AB_LOOP_SPAN_SEC by nudging B forward (or back if at EOF).
 */
export function setAbLoopEnd(
  current: AbLoopState,
  timeSec: number,
  duration: number
): AbLoopState {
  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (safeDur > 0 && safeDur < MIN_AB_LOOP_SPAN_SEC) {
    return EMPTY_AB_LOOP;
  }

  const rawA = current.startSec !== null ? clampTime(current.startSec, duration) : 0;
  const rawB = clampTime(timeSec, duration);

  let startSec = Math.min(rawA, rawB);
  let endSec = Math.max(rawA, rawB);

  if (endSec - startSec < MIN_AB_LOOP_SPAN_SEC) {
    if (safeDur <= 0 || startSec + MIN_AB_LOOP_SPAN_SEC <= safeDur) {
      endSec = startSec + MIN_AB_LOOP_SPAN_SEC;
    } else {
      endSec = safeDur;
      startSec = Math.max(0, safeDur - MIN_AB_LOOP_SPAN_SEC);
    }
  }

  return { startSec, endSec };
}

/**
 * Single-button / keyboard cycle for A–B loop:
 * - off -> sets point A at currentTime
 * - pending-b -> sets point B at currentTime (auto-ordering if needed)
 * - active -> clears loop back to off
 */
export function advanceAbLoop(
  current: AbLoopState,
  currentTime: number,
  duration: number
): { next: AbLoopState; action: 'set-a' | 'set-b' | 'cleared' } {
  const phase = getAbLoopPhase(current);
  if (phase === 'off') {
    return { next: setAbLoopStart(current, currentTime, duration), action: 'set-a' };
  }
  if (phase === 'pending-b') {
    return { next: setAbLoopEnd(current, currentTime, duration), action: 'set-b' };
  }
  return { next: EMPTY_AB_LOOP, action: 'cleared' };
}

/**
 * Returns the loop start timestamp to seek back to when playback reaches or passes point B,
 * or null when no wrap should occur.
 */
export function getAbLoopWrapTarget(
  loop: AbLoopState,
  currentTime: number
): number | null {
  if (loop.startSec === null || loop.endSec === null) return null;
  if (!Number.isFinite(currentTime)) return null;
  // Small 40ms lookahead tolerance prevents overshooting past B on coarse timeupdate ticks
  if (currentTime >= loop.endSec - 0.04) {
    return loop.startSec;
  }
  return null;
}

export interface AbLoopVisualRange {
  startPct: number;
  endPct: number | null;
  widthPct: number;
}

export function computeAbLoopVisualRange(
  loop: AbLoopState,
  duration: number
): AbLoopVisualRange | null {
  if (loop.startSec === null || !Number.isFinite(duration) || duration <= 0) {
    return null;
  }
  const startPct = Math.max(0, Math.min(100, (loop.startSec / duration) * 100));
  if (loop.endSec === null) {
    return { startPct, endPct: null, widthPct: 0 };
  }
  const endPct = Math.max(startPct, Math.min(100, (loop.endSec / duration) * 100));
  return {
    startPct,
    endPct,
    widthPct: Math.max(0, endPct - startPct),
  };
}

/**
 * Computes the next playback timestamp for a single-frame step forward or backward.
 * Uses the stream's measured/container source FPS when valid (10..240 fps),
 * otherwise falls back to cinema/anime 23.976 fps.
 */
export function computeFrameStepTarget(
  currentTime: number,
  duration: number,
  sourceFps: number | null | undefined,
  direction: -1 | 1
): { targetSec: number; stepSec: number; effectiveFps: number } {
  const effectiveFps =
    typeof sourceFps === 'number' && Number.isFinite(sourceFps) && sourceFps >= 10 && sourceFps <= 240
      ? sourceFps
      : DEFAULT_FALLBACK_FPS;
  const stepSec = 1 / effectiveFps;
  const base = Number.isFinite(currentTime) ? currentTime : 0;
  const maxSec = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  const rawTarget = base + direction * stepSec;
  const targetSec = Math.max(0, Math.min(maxSec, rawTarget));
  return { targetSec, stepSec, effectiveFps };
}

/**
 * Formats a clean, filesystem-safe PNG download filename for a captured video frame.
 */
export function buildFrameCaptureFilename(fileName: string | null | undefined, timeSec: number): string {
  const base = (fileName ?? 'heavenly-frame')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'heavenly-frame';

  const safeSec = Math.max(0, Number.isFinite(timeSec) ? Math.floor(timeSec) : 0);
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = hrs > 0 ? `${pad(hrs)}-${pad(mins)}-${pad(secs)}` : `${pad(mins)}-${pad(secs)}`;
  return `${base}_${stamp}.png`;
}

/**
 * Formats remaining playback duration as a clean minus-prefixed string (`−23:48` or `−1:04:12`).
 */
export function formatRemainingTime(currentTime: number, duration: number): string {
  const safeDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCur = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0;
  const remaining = Math.max(0, Math.ceil(safeDur - safeCur));
  const hrs = Math.floor(remaining / 3600);
  const mins = Math.floor((remaining % 3600) / 60);
  const secs = remaining % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `−${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `−${mins}:${pad(secs)}`;
}

export interface UpNextResolution {
  nextIndex: number;
  item: EpisodeQueueItem;
}

/**
 * Determines whether the Up Next episode countdown should appear when the current video ends.
 * Suppressed when repeat-one is active, an A–B loop is active, no next item exists,
 * or an anime watch-confirmation prompt is currently taking precedence.
 */
export function resolveUpNextEpisode(
  episodeQueue: EpisodeQueueItem[],
  currentEpisodeIndex: number,
  options: {
    repeatVideo: boolean;
    abLoopActive: boolean;
    watchPromptBlocking: boolean;
  }
): UpNextResolution | null {
  if (options.repeatVideo || options.abLoopActive || options.watchPromptBlocking) {
    return null;
  }
  if (currentEpisodeIndex < 0 || currentEpisodeIndex + 1 >= episodeQueue.length) {
    return null;
  }
  const nextIndex = currentEpisodeIndex + 1;
  const item = episodeQueue[nextIndex];
  if (!item) return null;
  return { nextIndex, item };
}

export type TimestampJumpMode = 'absolute' | 'relative' | 'percent';

export type TimestampJumpResult =
  | {
      ok: true;
      targetSec: number;
      clamped: boolean;
      mode: TimestampJumpMode;
    }
  | {
      ok: false;
      error: string;
    };

function parseUnitDurationSeconds(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  // Colon formats: MM:SS(.ms) or HH:MM:SS(.ms)
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length !== 2 && parts.length !== 3) return null;
    if (parts.some((p) => p.trim() === '')) return null;

    if (parts.length === 2) {
      const m = Number(parts[0]);
      const s = Number(parts[1]);
      if (!Number.isFinite(m) || !Number.isFinite(s) || m < 0 || s < 0 || !Number.isInteger(m)) {
        return null;
      }
      return m * 60 + s;
    }

    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if (
      !Number.isFinite(h) ||
      !Number.isFinite(m) ||
      !Number.isFinite(s) ||
      h < 0 ||
      m < 0 ||
      s < 0 ||
      !Number.isInteger(h) ||
      !Number.isInteger(m)
    ) {
      return null;
    }
    return h * 3600 + m * 60 + s;
  }

  // Natural unit syntax: e.g. "1h2m3s", "4m30s", "12m", "90s", "1.5m"
  if (/[hms]/i.test(trimmed)) {
    const unitRegex = /^(\d+(?:\.\d+)?h)?\s*(\d+(?:\.\d+)?m)?\s*(\d+(?:\.\d+)?s?)?$/i;
    const match = trimmed.match(unitRegex);
    if (!match || (!match[1] && !match[2] && !match[3])) return null;
    const h = match[1] ? Number.parseFloat(match[1]) : 0;
    const m = match[2] ? Number.parseFloat(match[2]) : 0;
    const s = match[3] ? Number.parseFloat(match[3]) : 0;
    if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
    return h * 3600 + m * 60 + s;
  }

  // Plain numeric seconds: e.g. "90" or "42.5"
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const sec = Number.parseFloat(trimmed);
    return Number.isFinite(sec) ? sec : null;
  }

  return null;
}

/**
 * Parses a user-entered jump timestamp into a bounded target playback second.
 * Supports:
 * - Absolute clocks: `14:32`, `1:05:10`, `90`, `12:34.5`
 * - Natural duration units: `1h2m30s`, `4m15s`, `90s`
 * - Relative jumps from currentTime: `+30`, `-15`, `+1:30`, `-2m`
 * - Duration percentages: `50%`, `25.5%`
 */
export function parseTimestampJumpInput(
  raw: string,
  currentTimeSec: number,
  durationSec: number
): TimestampJumpResult {
  const input = raw.trim();
  if (!input) {
    return { ok: false, error: 'Enter a time like 14:32, +30, 1h05m, or 50%.' };
  }

  const safeCurrent = Number.isFinite(currentTimeSec) && currentTimeSec > 0 ? currentTimeSec : 0;
  const hasDuration = Number.isFinite(durationSec) && durationSec > 0;
  const maxSec = hasDuration ? durationSec : Number.POSITIVE_INFINITY;

  // Percentage jump: e.g. "50%" or "12.5%"
  if (input.endsWith('%')) {
    if (!hasDuration) {
      return { ok: false, error: 'Percentage jumps need a known video duration.' };
    }
    const pctRaw = input.slice(0, -1).trim();
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(pctRaw)) {
      return { ok: false, error: 'Use a percentage from 0% to 100%.' };
    }
    const pct = Number.parseFloat(pctRaw);
    if (!Number.isFinite(pct)) {
      return { ok: false, error: 'Use a percentage from 0% to 100%.' };
    }
    const rawSec = (pct / 100) * durationSec;
    const clampedSec = Math.max(0, Math.min(maxSec, rawSec));
    return {
      ok: true,
      targetSec: clampedSec,
      clamped: Math.abs(clampedSec - rawSec) > 0.001,
      mode: 'percent',
    };
  }

  // Relative jump: leading '+' or '-'
  if (input.startsWith('+') || input.startsWith('-')) {
    const sign = input.startsWith('-') ? -1 : 1;
    const delta = parseUnitDurationSeconds(input.slice(1));
    if (delta === null) {
      return { ok: false, error: 'Try a relative jump like +30, -15, or +1:30.' };
    }
    const rawSec = safeCurrent + sign * delta;
    const clampedSec = Math.max(0, Math.min(maxSec, rawSec));
    return {
      ok: true,
      targetSec: clampedSec,
      clamped: Math.abs(clampedSec - rawSec) > 0.001,
      mode: 'relative',
    };
  }

  // Absolute jump
  const parsedSec = parseUnitDurationSeconds(input);
  if (parsedSec === null) {
    return { ok: false, error: 'Use MM:SS, HH:MM:SS, seconds, +offset, or %.' };
  }

  const clampedSec = Math.max(0, Math.min(maxSec, parsedSec));
  return {
    ok: true,
    targetSec: clampedSec,
    clamped: Math.abs(clampedSec - parsedSec) > 0.001,
    mode: 'absolute',
  };
}


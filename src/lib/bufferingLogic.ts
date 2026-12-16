import type { PlaybackStatus } from '../types/player';

export type MediaReadyStateCode = 0 | 1 | 2 | 3 | 4;

export interface BufferingProgressInput {
  status: PlaybackStatus;
  readyState: number;
  networkState?: number;
  bufferedRanges: Array<{ start: number; end: number }>;
  currentTime: number;
  duration: number;
  sourceKind?: 'file' | 'url' | 'magnet';
}

export interface BufferingEstimate {
  percent: number;
  readyState: MediaReadyStateCode;
  stageLabel: string;
  bufferedAheadSec: number;
  isStalled: boolean;
}

/**
 * Clamps any raw numeric readyState into the standard HTMLMediaElement range (0..4).
 */
export function clampMediaReadyState(raw: number | undefined): MediaReadyStateCode {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  const rounded = Math.round(raw);
  if (rounded <= 0) return 0;
  if (rounded >= 4) return 4;
  return rounded as MediaReadyStateCode;
}

/**
 * Returns a concise human-readable label describing the current media readyState stage.
 */
export function getReadyStateStageLabel(
  readyState: MediaReadyStateCode,
  sourceKind: 'file' | 'url' | 'magnet' = 'file'
): string {
  switch (readyState) {
    case 0:
      return sourceKind === 'file' ? 'Initializing local file' : 'Connecting to media stream';
    case 1:
      return 'Reading stream metadata';
    case 2:
      return 'Decoding current frame';
    case 3:
      return 'Buffering upcoming frames';
    case 4:
      return 'Playback ready';
  }
}

/**
 * Computes how many seconds are buffered ahead of `currentTime` inside the covering range.
 */
export function computeBufferedAheadSeconds(
  bufferedRanges: Array<{ start: number; end: number }>,
  currentTime: number
): number {
  if (!Array.isArray(bufferedRanges) || bufferedRanges.length === 0) return 0;
  const t = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;

  let bestAhead = 0;
  for (const range of bufferedRanges) {
    if (!range || !Number.isFinite(range.start) || !Number.isFinite(range.end)) continue;
    if (range.end <= range.start) continue;
    // Allow small 0.35s tolerance around keyframe boundaries
    if (t >= range.start - 0.35 && t <= range.end + 0.35) {
      const ahead = Math.max(0, range.end - t);
      if (ahead > bestAhead) bestAhead = ahead;
    }
  }
  return bestAhead;
}

/**
 * Estimates a 0–100% readiness progress value based on the media source's `readyState` (0–4),
 * refined with buffered lead ahead of the playhead and `networkState` activity.
 */
export function estimateBufferingProgress(input: BufferingProgressInput): BufferingEstimate {
  const readyState = clampMediaReadyState(input.readyState);
  const sourceKind = input.sourceKind ?? 'file';
  const stageLabel = getReadyStateStageLabel(readyState, sourceKind);
  const bufferedAheadSec = computeBufferedAheadSeconds(input.bufferedRanges, input.currentTime);

  // Target buffer lead scales gently for short clips vs full episodes (2s..10s)
  const targetLeadSec =
    Number.isFinite(input.duration) && input.duration > 0
      ? Math.max(2, Math.min(10, input.duration * 0.25))
      : 6;
  const leadRatio = Math.max(0, Math.min(1, bufferedAheadSec / targetLeadSec));

  const isNetworkLoading = input.networkState === 2;
  const isActivelyWaiting = input.status === 'opening' || input.status === 'buffering';

  let rawPercent: number;
  switch (readyState) {
    case 0:
      // HAVE_NOTHING: distinguish idle probe (10%) vs active network/file fetch (20%)
      rawPercent = isNetworkLoading ? 20 : 12;
      break;
    case 1:
      // HAVE_METADATA: 38%..56% refined by buffered lead
      rawPercent = 38 + leadRatio * 18;
      break;
    case 2:
      // HAVE_CURRENT_DATA: 64%..80% refined by buffered lead
      rawPercent = 64 + leadRatio * 16;
      break;
    case 3:
      // HAVE_FUTURE_DATA: 84%..96% refined by buffered lead
      rawPercent = 84 + leadRatio * 12;
      break;
    case 4:
      // HAVE_ENOUGH_DATA: 99% while overlay is transitioning out, 100% once ready
      rawPercent = isActivelyWaiting ? 99 : 100;
      break;
  }

  const percent = Math.max(0, Math.min(100, Math.round(rawPercent)));
  const isStalled = isActivelyWaiting && isNetworkLoading && readyState < 3 && bufferedAheadSec < 0.25;

  return {
    percent,
    readyState,
    stageLabel,
    bufferedAheadSec,
    isStalled,
  };
}

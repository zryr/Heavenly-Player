import type { ResumeRecord } from '../types/player';

export const DEFAULT_MAX_PROGRESS_RECORDS = 240;

const VALID_SOURCE_KINDS = new Set<NonNullable<ResumeRecord['sourceKind']>>([
  'file',
  'url',
  'magnet',
]);

/**
 * Validates and sanitizes a raw record retrieved from IndexedDB or BroadcastChannel.
 * Returns null if the entry is missing required identity fields or is malformed.
 */
export function normalizeStoredProgressRecord(raw: unknown): ResumeRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<ResumeRecord>;

  const fileId = typeof candidate.fileId === 'string' ? candidate.fileId.trim() : '';
  const fileName = typeof candidate.fileName === 'string' ? candidate.fileName.trim() : '';
  if (!fileId || !fileName) return null;

  const fileSize =
    typeof candidate.fileSize === 'number' && Number.isFinite(candidate.fileSize) && candidate.fileSize >= 0
      ? Math.floor(candidate.fileSize)
      : 0;

  const rawDuration =
    typeof candidate.durationSec === 'number' && Number.isFinite(candidate.durationSec) && candidate.durationSec >= 0
      ? candidate.durationSec
      : 0;

  const rawPosition =
    typeof candidate.positionSec === 'number' && Number.isFinite(candidate.positionSec) && candidate.positionSec >= 0
      ? candidate.positionSec
      : 0;

  const positionSec = rawDuration > 0 ? Math.min(rawPosition, rawDuration) : rawPosition;

  const updatedAt =
    typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt) && candidate.updatedAt > 0
      ? Math.floor(candidate.updatedAt)
      : Date.now();

  const completed = typeof candidate.completed === 'boolean' ? candidate.completed : undefined;

  const thumbnailDataUrl =
    typeof candidate.thumbnailDataUrl === 'string' &&
    candidate.thumbnailDataUrl.startsWith('data:image/')
      ? candidate.thumbnailDataUrl
      : undefined;

  const lastCapturedAtSec =
    typeof candidate.lastCapturedAtSec === 'number' &&
    Number.isFinite(candidate.lastCapturedAtSec) &&
    candidate.lastCapturedAtSec >= 0
      ? candidate.lastCapturedAtSec
      : undefined;

  const sourceKind =
    typeof candidate.sourceKind === 'string' &&
    VALID_SOURCE_KINDS.has(candidate.sourceKind as NonNullable<ResumeRecord['sourceKind']>)
      ? (candidate.sourceKind as NonNullable<ResumeRecord['sourceKind']>)
      : 'file';

  const sourceUrl =
    typeof candidate.sourceUrl === 'string' && candidate.sourceUrl.trim().length > 0
      ? candidate.sourceUrl.trim()
      : undefined;

  return {
    fileId,
    fileName,
    fileSize,
    positionSec,
    durationSec: rawDuration,
    updatedAt,
    ...(completed !== undefined ? { completed } : {}),
    ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
    ...(lastCapturedAtSec !== undefined ? { lastCapturedAtSec } : {}),
    sourceKind,
    ...(sourceUrl ? { sourceUrl } : {}),
  };
}

/**
 * Deterministically merges two ResumeRecords for the same fileId using last-write-wins
 * on `updatedAt`, while preserving richer optional fields (scene thumbnail, sourceUrl,
 * known duration) from the older record when the newer snapshot omits them.
 */
export function mergeResumeRecord(
  first: ResumeRecord | undefined,
  second: ResumeRecord | undefined
): ResumeRecord | undefined {
  if (!first) return second;
  if (!second) return first;

  const firstTs = first.updatedAt ?? 0;
  const secondTs = second.updatedAt ?? 0;

  // Prefer strictly newer record; on exact timestamp ties, prefer the one with richer data
  let winner: ResumeRecord;
  let fallback: ResumeRecord;
  if (secondTs > firstTs) {
    winner = second;
    fallback = first;
  } else if (firstTs > secondTs) {
    winner = first;
    fallback = second;
  } else {
    const firstScore =
      (first.thumbnailDataUrl ? 2 : 0) + (first.durationSec > 0 ? 1 : 0) + (first.positionSec > 0 ? 1 : 0);
    const secondScore =
      (second.thumbnailDataUrl ? 2 : 0) + (second.durationSec > 0 ? 1 : 0) + (second.positionSec > 0 ? 1 : 0);
    if (secondScore > firstScore) {
      winner = second;
      fallback = first;
    } else {
      winner = first;
      fallback = second;
    }
  }

  return {
    ...winner,
    durationSec: winner.durationSec > 0 ? winner.durationSec : fallback.durationSec,
    fileSize: winner.fileSize > 0 ? winner.fileSize : fallback.fileSize,
    thumbnailDataUrl: winner.thumbnailDataUrl ?? fallback.thumbnailDataUrl,
    lastCapturedAtSec: winner.thumbnailDataUrl
      ? (winner.lastCapturedAtSec ?? winner.positionSec)
      : fallback.lastCapturedAtSec,
    sourceKind: winner.sourceKind ?? fallback.sourceKind ?? 'file',
    sourceUrl: winner.sourceUrl ?? fallback.sourceUrl,
  };
}

function recordsEquivalent(a: ResumeRecord | undefined, b: ResumeRecord | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.fileId === b.fileId &&
    a.fileName === b.fileName &&
    a.fileSize === b.fileSize &&
    Math.abs(a.positionSec - b.positionSec) < 0.01 &&
    Math.abs(a.durationSec - b.durationSec) < 0.01 &&
    a.updatedAt === b.updatedAt &&
    Boolean(a.completed) === Boolean(b.completed) &&
    (a.thumbnailDataUrl ?? '') === (b.thumbnailDataUrl ?? '') &&
    (a.sourceKind ?? 'file') === (b.sourceKind ?? 'file') &&
    (a.sourceUrl ?? '') === (b.sourceUrl ?? '')
  );
}

export interface MergeProgressMapsResult {
  merged: Record<string, ResumeRecord>;
  /** Records present or newer in `localMap` that should be backfilled into IndexedDB */
  recordsToPushToDb: ResumeRecord[];
  /** True if `merged` differs from `localMap` (requires updating React state) */
  changed: boolean;
}

/**
 * Merges an in-memory / localStorage resume map with records loaded from IndexedDB.
 * Identifies legacy localStorage-only or newer in-memory records to backfill into IndexedDB,
 * and caps the merged map cleanly at `maxEntries` by most-recent `updatedAt`.
 */
export function mergeResumeRecordMaps(
  localMap: Record<string, ResumeRecord>,
  dbMap: Record<string, ResumeRecord>,
  maxEntries = DEFAULT_MAX_PROGRESS_RECORDS
): MergeProgressMapsResult {
  const allIds = new Set<string>([...Object.keys(localMap), ...Object.keys(dbMap)]);
  const combined: Array<[string, ResumeRecord]> = [];
  const recordsToPushToDb: ResumeRecord[] = [];

  for (const id of allIds) {
    const localRec = localMap[id];
    const dbRec = dbMap[id];
    const mergedRec = mergeResumeRecord(localRec, dbRec);
    if (!mergedRec) continue;

    combined.push([id, mergedRec]);

    // Push to IndexedDB if the DB doesn't have it yet or if the merged record is richer/newer than DB
    if (!dbRec || !recordsEquivalent(mergedRec, dbRec)) {
      recordsToPushToDb.push(mergedRec);
    }
  }

  combined.sort((a, b) => (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0));
  const bounded = maxEntries > 0 ? combined.slice(0, maxEntries) : combined;
  const merged = Object.fromEntries(bounded);

  let changed = Object.keys(merged).length !== Object.keys(localMap).length;
  if (!changed) {
    for (const [id, rec] of bounded) {
      if (!recordsEquivalent(localMap[id], rec)) {
        changed = true;
        break;
      }
    }
  }

  return { merged, recordsToPushToDb, changed };
}

/**
 * Decides whether a progress update should be persisted to IndexedDB and broadcast
 * across sessions, avoiding redundant writes when playback hasn't moved meaningfully.
 */
export function shouldPersistProgressUpdate(
  previous: ResumeRecord | undefined,
  next: ResumeRecord,
  options?: {
    minDeltaSec?: number;
    minIntervalMs?: number;
    force?: boolean;
  }
): boolean {
  if (!previous || options?.force) return true;
  if (Boolean(previous.completed) !== Boolean(next.completed)) return true;
  if (next.thumbnailDataUrl && next.thumbnailDataUrl !== previous.thumbnailDataUrl) return true;
  if (Math.abs(next.durationSec - previous.durationSec) >= 0.5) return true;

  const minDeltaSec = options?.minDeltaSec ?? 0.5;
  const minIntervalMs = options?.minIntervalMs ?? 2000;
  const deltaSec = Math.abs(next.positionSec - previous.positionSec);
  const elapsedMs = Math.max(0, (next.updatedAt ?? 0) - (previous.updatedAt ?? 0));

  return deltaSec >= minDeltaSec || elapsedMs >= minIntervalMs;
}

/**
 * Pure immutable removal helper for deleting a Continue Watching progress record.
 */
export function removeProgressRecordFromMap(
  map: Record<string, ResumeRecord>,
  fileId: string
): Record<string, ResumeRecord> {
  if (!(fileId in map)) return map;
  const next = { ...map };
  delete next[fileId];
  return next;
}

/**
 * Returns the stale `fileId` keys to prune from IndexedDB if stored records exceed `maxEntries`.
 */
export function computePrunedRecordIds(
  records: ResumeRecord[],
  maxEntries = DEFAULT_MAX_PROGRESS_RECORDS
): string[] {
  if (maxEntries <= 0 || records.length <= maxEntries) return [];
  const sorted = [...records].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return sorted.slice(maxEntries).map((r) => r.fileId);
}

/**
 * Pure helper that toggles an episode's watched (`completed`) state in the resume record map.
 * - Marking watched sets `completed: true` (and aligns `positionSec` to `durationSec` when known).
 * - Marking unwatched sets `completed: false` and resets `positionSec` to `0` while preserving
 *   any saved poster thumbnail and duration so queue cards keep their visual framing.
 */
export function toggleEpisodeWatchedRecord(
  existing: ResumeRecord | undefined,
  episode: { fileId: string; fileName: string; fileSize: number },
  nowMs = Date.now()
): { nextRecord: ResumeRecord; markedWatched: boolean } {
  const wasCompleted = Boolean(existing?.completed);
  const markedWatched = !wasCompleted;
  const knownDuration =
    existing && Number.isFinite(existing.durationSec) && existing.durationSec > 0
      ? existing.durationSec
      : 0;

  const nextRecord: ResumeRecord = {
    ...(existing ?? {}),
    fileId: episode.fileId,
    fileName: existing?.fileName || episode.fileName,
    fileSize:
      typeof existing?.fileSize === 'number' && existing.fileSize > 0
        ? existing.fileSize
        : Math.max(0, Math.floor(episode.fileSize || 0)),
    durationSec: knownDuration,
    positionSec: markedWatched ? knownDuration : 0,
    completed: markedWatched,
    updatedAt: Math.floor(nowMs),
    sourceKind: existing?.sourceKind ?? 'file',
  };

  return { nextRecord, markedWatched };
}


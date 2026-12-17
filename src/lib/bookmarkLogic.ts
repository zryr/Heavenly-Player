import type { VideoBookmark } from '../types/player';
import { formatTime } from './format';
import { sanitizeBookmarkNote, stripBookmarkMarkdown } from './bookmarkMarkdown';

export const MAX_BOOKMARKS_PER_FILE = 60;
export const MAX_BOOKMARK_TAGS = 8;
export const MAX_BOOKMARK_TAG_LENGTH = 24;

export function buildDefaultBookmarkLabel(timeSec: number): string {
  return `Moment at ${formatTime(timeSec)}`;
}

export function sortBookmarksChronologically(bookmarks: VideoBookmark[]): VideoBookmark[] {
  return [...bookmarks].sort((a, b) => a.timeSec - b.timeSec || a.createdAt - b.createdAt);
}

export interface BookmarkStepResult {
  bookmark: VideoBookmark;
  index: number;
  total: number;
}

/**
 * Finds the bookmark closest to `currentTimeSec` within `toleranceSec` (defaults to 1.25s),
 * or returns `null` when no bookmark is near the current playhead.
 */
export function findActiveBookmarkId(
  bookmarks: VideoBookmark[],
  currentTimeSec: number,
  toleranceSec = 1.25
): string | null {
  if (!bookmarks.length || !Number.isFinite(currentTimeSec)) return null;
  let bestId: string | null = null;
  let bestDist = toleranceSec;
  for (const bm of bookmarks) {
    const dist = Math.abs(bm.timeSec - currentTimeSec);
    if (dist <= bestDist) {
      bestDist = dist;
      bestId = bm.id;
    }
  }
  return bestId;
}

/**
 * Resolves the target bookmark when stepping backward or forward from `currentTimeSec`.
 * - `next`: first bookmark strictly after `currentTimeSec + 0.35s`.
 * - `prev`: last bookmark strictly before `currentTimeSec - 0.85s` so repeated backward
 *   steps advance past the bookmark currently under the playhead instead of stalling.
 */
export function resolveBookmarkStepTarget(
  bookmarks: VideoBookmark[],
  currentTimeSec: number,
  direction: 'prev' | 'next'
): BookmarkStepResult | null {
  if (!bookmarks.length || !Number.isFinite(currentTimeSec)) return null;
  const sorted = sortBookmarksChronologically(bookmarks);
  const safeTime = Math.max(0, currentTimeSec);

  if (direction === 'next') {
    const idx = sorted.findIndex((bm) => bm.timeSec > safeTime + 0.35);
    if (idx < 0) return null;
    return { bookmark: sorted[idx], index: idx, total: sorted.length };
  }

  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    if (sorted[i].timeSec < safeTime - 0.85) {
      return { bookmark: sorted[i], index: i, total: sorted.length };
    }
  }
  return null;
}

/**
 * Normalizes a comma/whitespace/hash-separated tag string or tag array into a clean,
 * deduplicated list of lowercase tags (e.g. "#Sakuga, Fight Scene, sakuga" -> ["sakuga", "fight-scene"]).
 */
export function normalizeBookmarkTags(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const pieces = Array.isArray(raw)
    ? raw
    : raw.split(/[,;\n]+/);

  const out: string[] = [];
  const seen = new Set<string>();

  for (const piece of pieces) {
    if (typeof piece !== 'string') continue;
    // Allow space-separated #hashtags inside a single token (e.g. "#sakuga #ost")
    const subParts = piece.includes('#')
      ? piece.split(/\s+/)
      : [piece];

    for (const part of subParts) {
      const cleaned = part
        .trim()
        .replace(/^#+/, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}_\- ]+/gu, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, MAX_BOOKMARK_TAG_LENGTH);

      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      out.push(cleaned);
      if (out.length >= MAX_BOOKMARK_TAGS) return out;
    }
  }

  return out;
}

export interface BookmarkTagCount {
  tag: string;
  count: number;
}

/**
 * Collects unique tags across a list of bookmarks, sorted by frequency descending then alphabetically.
 */
export function collectBookmarkTags(bookmarks: VideoBookmark[]): BookmarkTagCount[] {
  const counts = new Map<string, number>();
  for (const bm of bookmarks) {
    if (!Array.isArray(bm.tags)) continue;
    for (const tag of bm.tags) {
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * Filters bookmarks by an optional active tag and/or multi-token search query
 * matching label, markdown note text, tag names, or formatted timestamp.
 */
export function filterBookmarks(
  bookmarks: VideoBookmark[],
  query: string,
  activeTag: string | null
): VideoBookmark[] {
  const normTag = activeTag ? activeTag.trim().toLowerCase() : null;
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (!normTag && tokens.length === 0) return bookmarks;

  return bookmarks.filter((bm) => {
    const tags = Array.isArray(bm.tags) ? bm.tags : [];
    if (normTag && !tags.includes(normTag)) {
      return false;
    }
    if (tokens.length === 0) return true;

    const searchable = [
      bm.label,
      bm.fileName,
      bm.note ? stripBookmarkMarkdown(bm.note) : '',
      bm.note ?? '',
      tags.map((t) => `#${t} ${t}`).join(' '),
      formatTime(bm.timeSec),
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((tok) => searchable.includes(tok));
  });
}

/**
 * Adds a timestamp bookmark for `fileId`. If a bookmark already exists within 1.0s,
 * updates its label/note/tags/thumbnail cleanly instead of creating duplicate jitter entries.
 */
export function upsertBookmarkForFile(
  bookmarkMap: Record<string, VideoBookmark[]>,
  input: {
    fileId: string;
    fileName: string;
    timeSec: number;
    label?: string;
    note?: string;
    tags?: string[] | string;
    thumbnailDataUrl?: string;
    now?: number;
  }
): {
  nextMap: Record<string, VideoBookmark[]>;
  bookmark: VideoBookmark;
  updatedExisting: boolean;
} {
  const now = input.now ?? Date.now();
  const safeTime = Math.max(0, Number(input.timeSec.toFixed(2)));
  const cleanLabel = (input.label ?? '').trim().slice(0, 64) || buildDefaultBookmarkLabel(safeTime);
  const cleanNote = sanitizeBookmarkNote(input.note);
  const cleanTags = normalizeBookmarkTags(input.tags);
  const existingList = bookmarkMap[input.fileId] ?? [];

  const nearIdx = existingList.findIndex((b) => Math.abs(b.timeSec - safeTime) <= 1.0);
  if (nearIdx >= 0) {
    const prevBm = existingList[nearIdx];
    const mergedTags =
      cleanTags.length > 0
        ? normalizeBookmarkTags([...(prevBm.tags ?? []), ...cleanTags])
        : prevBm.tags;
    const updated: VideoBookmark = {
      ...prevBm,
      timeSec: safeTime,
      label: cleanLabel,
      note: cleanNote !== undefined ? cleanNote : prevBm.note,
      tags: mergedTags && mergedTags.length > 0 ? mergedTags : undefined,
      thumbnailDataUrl: input.thumbnailDataUrl ?? prevBm.thumbnailDataUrl,
    };
    const nextList = sortBookmarksChronologically(
      existingList.map((b, idx) => (idx === nearIdx ? updated : b))
    );
    return {
      nextMap: { ...bookmarkMap, [input.fileId]: nextList },
      bookmark: updated,
      updatedExisting: true,
    };
  }

  const bookmark: VideoBookmark = {
    id: `bm_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    fileId: input.fileId,
    fileName: input.fileName,
    timeSec: safeTime,
    label: cleanLabel,
    ...(cleanNote ? { note: cleanNote } : {}),
    ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
    createdAt: now,
    thumbnailDataUrl: input.thumbnailDataUrl,
  };

  const nextList = sortBookmarksChronologically([...existingList, bookmark]).slice(
    0,
    MAX_BOOKMARKS_PER_FILE
  );

  return {
    nextMap: { ...bookmarkMap, [input.fileId]: nextList },
    bookmark,
    updatedExisting: false,
  };
}

export function renameBookmarkInMap(
  bookmarkMap: Record<string, VideoBookmark[]>,
  fileId: string,
  bookmarkId: string,
  nextLabel: string
): Record<string, VideoBookmark[]> {
  const clean = nextLabel.trim().slice(0, 64);
  if (!clean) return bookmarkMap;
  const list = bookmarkMap[fileId];
  if (!list) return bookmarkMap;
  return {
    ...bookmarkMap,
    [fileId]: list.map((b) => (b.id === bookmarkId ? { ...b, label: clean } : b)),
  };
}

/**
 * Clamps a bookmark scrub timestamp safely into [0, durationSec] with 0.01s precision.
 */
export function clampBookmarkScrubTime(timeSec: number, durationSec: number): number {
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const safeMax = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : Math.max(0, safeTime);
  const clamped = Math.max(0, Math.min(safeMax, safeTime));
  return Number(clamped.toFixed(2));
}

export const THUMBNAIL_SCRUB_DRAG_THRESHOLD_PX = 5;

/**
 * Computes the target bookmark timestamp when dragging horizontally across an inline
 * bookmark thumbnail preview. Uses a duration-adaptive scrub window so short clips
 * reach across their full length while long episodes/movies stay finely controllable.
 */
export function computeInlineThumbnailScrubTime(
  startTimeSec: number,
  deltaPx: number,
  thumbWidthPx: number,
  durationSec: number
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return Math.max(0, Number.isFinite(startTimeSec) ? Number(startTimeSec.toFixed(2)) : 0);
  }
  const safeStart = clampBookmarkScrubTime(startTimeSec, durationSec);
  const safeDelta = Number.isFinite(deltaPx) ? deltaPx : 0;
  const safeWidth = Math.max(40, Number.isFinite(thumbWidthPx) ? thumbWidthPx : 96);
  const windowSec =
    durationSec <= 60
      ? Math.max(6, durationSec * 0.75)
      : Math.min(120, Math.max(30, durationSec * 0.06));
  const rawNext = safeStart + (safeDelta / safeWidth) * windowSec;
  return clampBookmarkScrubTime(rawNext, durationSec);
}

/**
 * Formats a concise signed offset between a draft timestamp and the original bookmark
 * timestamp (e.g. "+4.5s", "-12s", "+1m 05s"), or returns null when unchanged.
 */
export function formatBookmarkTimeDelta(draftSec: number, originalSec: number): string | null {
  if (!Number.isFinite(draftSec) || !Number.isFinite(originalSec)) return null;
  const diff = draftSec - originalSec;
  if (Math.abs(diff) < 0.05) return null;
  const sign = diff > 0 ? '+' : '-';
  const abs = Math.abs(diff);
  if (abs < 60) {
    const rounded = Number(abs.toFixed(1));
    const text = Number.isInteger(rounded) ? `${rounded}s` : `${rounded.toFixed(1)}s`;
    return `${sign}${text}`;
  }
  const mins = Math.floor(abs / 60);
  const secs = Math.round(abs % 60);
  if (secs === 60) {
    return `${sign}${mins + 1}m 00s`;
  }
  return `${sign}${mins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * Updates an existing bookmark's timestamp, label, custom markdown note, tags, and/or re-captured thumbnail.
 * - Clamps `timeSec` into [0, maxDurationSec] when `maxDurationSec` is provided.
 * - Automatically refreshes auto-generated "Moment at M:SS" labels when the user
 *   moves the timestamp without editing the label text.
 * - Preserves existing note/tags/thumbnail when omitted from `patch`.
 * - Clears note/tags cleanly when explicitly set to empty string / empty array.
 * - Re-sorts the file's bookmarks chronologically after timestamp changes.
 */
export function updateBookmarkInMap(
  bookmarkMap: Record<string, VideoBookmark[]>,
  fileId: string,
  bookmarkId: string,
  patch: {
    timeSec?: number;
    label?: string;
    note?: string;
    tags?: string[] | string;
    thumbnailDataUrl?: string;
    maxDurationSec?: number;
  }
): {
  nextMap: Record<string, VideoBookmark[]>;
  bookmark: VideoBookmark | null;
} {
  const list = bookmarkMap[fileId];
  if (!list) return { nextMap: bookmarkMap, bookmark: null };
  const idx = list.findIndex((b) => b.id === bookmarkId);
  if (idx < 0) return { nextMap: bookmarkMap, bookmark: null };

  const current = list[idx];
  const nextTime =
    typeof patch.timeSec === 'number' && Number.isFinite(patch.timeSec)
      ? clampBookmarkScrubTime(
          patch.timeSec,
          typeof patch.maxDurationSec === 'number' && patch.maxDurationSec > 0
            ? patch.maxDurationSec
            : Math.max(patch.timeSec, current.timeSec)
        )
      : current.timeSec;

  const rawLabel = typeof patch.label === 'string' ? patch.label.trim().slice(0, 64) : undefined;
  const wasDefaultLabel = current.label === buildDefaultBookmarkLabel(current.timeSec);

  let nextLabel = current.label;
  if (rawLabel !== undefined) {
    if (!rawLabel) {
      nextLabel = buildDefaultBookmarkLabel(nextTime);
    } else if (wasDefaultLabel && rawLabel === current.label && Math.abs(nextTime - current.timeSec) >= 0.05) {
      nextLabel = buildDefaultBookmarkLabel(nextTime);
    } else {
      nextLabel = rawLabel;
    }
  } else if (wasDefaultLabel && Math.abs(nextTime - current.timeSec) >= 0.05) {
    nextLabel = buildDefaultBookmarkLabel(nextTime);
  }

  const nextNote =
    patch.note !== undefined ? sanitizeBookmarkNote(patch.note) : current.note;

  let nextTags = current.tags;
  if (patch.tags !== undefined) {
    const normalized = normalizeBookmarkTags(patch.tags);
    nextTags = normalized.length > 0 ? normalized : undefined;
  }

  const nextThumb =
    typeof patch.thumbnailDataUrl === 'string' && patch.thumbnailDataUrl.startsWith('data:image/')
      ? patch.thumbnailDataUrl
      : current.thumbnailDataUrl;

  const updated: VideoBookmark = {
    ...current,
    timeSec: nextTime,
    label: nextLabel,
    note: nextNote,
    tags: nextTags,
    thumbnailDataUrl: nextThumb,
  };
  if (updated.note === undefined) delete updated.note;
  if (updated.tags === undefined) delete updated.tags;

  const nextList = sortBookmarksChronologically(
    list.map((b, i) => (i === idx ? updated : b))
  );

  return {
    nextMap: { ...bookmarkMap, [fileId]: nextList },
    bookmark: updated,
  };
}

export function deleteBookmarkFromMap(
  bookmarkMap: Record<string, VideoBookmark[]>,
  fileId: string,
  bookmarkId: string
): Record<string, VideoBookmark[]> {
  const list = bookmarkMap[fileId];
  if (!list) return bookmarkMap;
  const filtered = list.filter((b) => b.id !== bookmarkId);
  if (filtered.length === 0) {
    const next = { ...bookmarkMap };
    delete next[fileId];
    return next;
  }
  return { ...bookmarkMap, [fileId]: filtered };
}

export function getAllBookmarksFlattened(
  bookmarkMap: Record<string, VideoBookmark[]>
): VideoBookmark[] {
  return Object.values(bookmarkMap)
    .flat()
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Merges a batch of imported bookmark candidates into `fileId`'s bookmark list:
 * - Clamps timestamps safely within `[0, maxDurationSec]` when duration is known.
 * - Deduplicates against bookmarks within 1.0s via `upsertBookmarkForFile`.
 * - Preserves chronological order and `MAX_BOOKMARKS_PER_FILE` cap.
 */
export function mergeImportedBookmarksForFile(
  bookmarkMap: Record<string, VideoBookmark[]>,
  input: {
    fileId: string;
    fileName: string;
    items: Array<{
      timeSec: number;
      label?: string;
      note?: string;
      tags?: string[];
      createdAt?: number;
    }>;
    maxDurationSec?: number;
    now?: number;
  }
): {
  nextMap: Record<string, VideoBookmark[]>;
  addedCount: number;
  updatedCount: number;
  lastBookmark: VideoBookmark | null;
} {
  let nextMap = bookmarkMap;
  let addedCount = 0;
  let updatedCount = 0;
  let lastBookmark: VideoBookmark | null = null;
  const baseNow = input.now ?? Date.now();
  const hasMax =
    typeof input.maxDurationSec === 'number' &&
    Number.isFinite(input.maxDurationSec) &&
    input.maxDurationSec > 0;

  for (let i = 0; i < input.items.length; i += 1) {
    const raw = input.items[i];
    if (!Number.isFinite(raw.timeSec) || raw.timeSec < 0) continue;
    const clampedTime = hasMax
      ? clampBookmarkScrubTime(raw.timeSec, input.maxDurationSec!)
      : Math.max(0, Number(raw.timeSec.toFixed(2)));

    const res = upsertBookmarkForFile(nextMap, {
      fileId: input.fileId,
      fileName: input.fileName,
      timeSec: clampedTime,
      label: raw.label,
      note: raw.note,
      tags: raw.tags,
      now: raw.createdAt ?? baseNow + i,
    });
    nextMap = res.nextMap;
    lastBookmark = res.bookmark;
    if (res.updatedExisting) {
      updatedCount += 1;
    } else {
      addedCount += 1;
    }
  }

  return {
    nextMap,
    addedCount,
    updatedCount,
    lastBookmark,
  };
}


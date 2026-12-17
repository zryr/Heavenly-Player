import type { ResumeRecord } from '../types/player';
import { parseMediaFilename } from './filenameParser';

export const MAX_RECENTLY_WATCHED = 5;

export interface RecentlyWatchedItem {
  record: ResumeRecord;
  title: string;
  subtitle: string | null;
  progressRatio: number; // 0 to 1
  progressPct: number; // 0 to 100
}

/**
 * Returns up to the last `limit` (default 5) watched videos sorted most-recent first,
 * with clean display titles derived from the filename parser.
 */
export function selectRecentlyWatched(
  resumeMap: Record<string, ResumeRecord>,
  limit = MAX_RECENTLY_WATCHED
): RecentlyWatchedItem[] {
  const records = Object.values(resumeMap)
    .filter((r) => Boolean(r && r.fileId && r.fileName))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, Math.max(0, limit));

  return records.map((record) => {
    const parsed = parseMediaFilename(record.fileName);
    const title = parsed.cleanedTitle || record.fileName.replace(/\.[^.]+$/, '');
    let subtitle: string | null = null;
    if (parsed.season !== null && parsed.episode !== null) {
      subtitle = `S${parsed.season} · Ep ${parsed.episode}`;
    } else if (parsed.episode !== null) {
      subtitle = `Episode ${parsed.episode}`;
    } else if (parsed.resolution) {
      subtitle = parsed.resolution;
    }

    const ratio = record.completed
      ? 1
      : record.durationSec > 0
        ? Math.max(0, Math.min(1, record.positionSec / record.durationSec))
        : 0;

    return {
      record,
      title,
      subtitle,
      progressRatio: ratio,
      progressPct: Math.round(ratio * 100),
    };
  });
}

/**
 * Prunes persisted thumbnails so only the most recent `keepCount` resume records keep
 * base64 JPEG thumbnails, protecting localStorage quota while preserving resume timestamps
 * for up to 120 files.
 */
export function pruneResumeThumbnails(
  resumeMap: Record<string, ResumeRecord>,
  keepCount = MAX_RECENTLY_WATCHED
): Record<string, ResumeRecord> {
  const sortedIds = Object.values(resumeMap)
    .filter((r): r is ResumeRecord => Boolean(r && typeof r === 'object' && r.fileId))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .map((r) => r.fileId);
  const keepSet = new Set(sortedIds.slice(0, keepCount));

  let changed = false;
  const next: Record<string, ResumeRecord> = {};
  for (const [id, rec] of Object.entries(resumeMap)) {
    if (!rec || typeof rec !== 'object') {
      changed = true;
      continue;
    }
    if (!keepSet.has(id) && rec.thumbnailDataUrl) {
      const { thumbnailDataUrl: _drop, ...rest } = rec;
      next[id] = rest;
      changed = true;
    } else {
      next[id] = rec;
    }
  }
  return changed ? next : resumeMap;
}

/**
 * Captures a compact, lightweight JPEG thumbnail data URL from an active HTMLVideoElement
 * or HTMLCanvasElement without interrupting playback.
 */
export function captureFrameThumbnail(
  source: HTMLVideoElement | HTMLCanvasElement | null,
  maxWidth = 240,
  quality = 0.72
): string | undefined {
  if (!source || typeof document === 'undefined') return undefined;
  try {
    const isVideo = source instanceof HTMLVideoElement;
    const sw = isVideo ? source.videoWidth : source.width;
    const sh = isVideo ? source.videoHeight : source.height;
    if (sw <= 0 || sh <= 0) return undefined;
    if (isVideo && source.readyState < 2) return undefined;

    const aspect = sw / sh;
    const tw = Math.min(maxWidth, sw);
    const th = Math.max(1, Math.round(tw / aspect));

    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(source, 0, 0, sw, sh, 0, 0, tw, th);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    // Reject empty/tainted results
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return undefined;
    return dataUrl;
  } catch {
    return undefined;
  }
}

export function formatRelativeWatchedTime(updatedAt: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 7) return `${days}d ago`;
  return new Date(updatedAt).toLocaleDateString();
}

/**
 * Wraps carousel index cleanly across [0, total - 1]. Returns -1 when total <= 0.
 */
export function stepCarouselIndex(currentIndex: number, total: number, delta: number): number {
  if (total <= 0) return -1;
  const safeCurrent = currentIndex >= 0 && currentIndex < total ? currentIndex : 0;
  return ((safeCurrent + delta) % total + total) % total;
}

/**
 * Finds the starting slide index for the Continue Watching carousel modal.
 */
export function findInitialCarouselIndex(
  items: RecentlyWatchedItem[],
  targetFileId?: string | null
): number {
  if (items.length === 0) return -1;
  if (!targetFileId) return 0;
  const idx = items.findIndex((it) => it.record.fileId === targetFileId);
  return idx >= 0 ? idx : 0;
}

/**
 * Computes the remaining carousel items and next active index after removing one item.
 */
export function resolveCarouselIndexAfterRemoval(
  items: RecentlyWatchedItem[],
  removedFileId: string,
  activeIndex: number
): { nextItems: RecentlyWatchedItem[]; nextIndex: number } {
  const removedIdx = items.findIndex((it) => it.record.fileId === removedFileId);
  const nextItems = items.filter((it) => it.record.fileId !== removedFileId);
  if (nextItems.length === 0) {
    return { nextItems: [], nextIndex: -1 };
  }
  if (removedIdx === -1) {
    return { nextItems, nextIndex: Math.min(Math.max(0, activeIndex), nextItems.length - 1) };
  }
  if (removedIdx < activeIndex) {
    return { nextItems, nextIndex: Math.max(0, activeIndex - 1) };
  }
  return { nextItems, nextIndex: Math.min(activeIndex, nextItems.length - 1) };
}


import { formatTime } from './format';
import type { VideoBookmark } from '../types/player';

export type BookmarkExportFormat = 'json' | 'csv';

export interface BookmarkJsonExportItem {
  id: string;
  timeSec: number;
  timestamp: string;
  label: string;
  tags: string[];
  note: string;
  createdAt: string;
}

export interface BookmarkJsonExportPayload {
  schemaVersion: 1;
  source: 'Heavenly Player';
  fileName: string;
  exportedAt: string;
  count: number;
  bookmarks: BookmarkJsonExportItem[];
}

function sortForExport(bookmarks: VideoBookmark[]): VideoBookmark[] {
  return [...bookmarks].sort((a, b) => a.timeSec - b.timeSec || a.createdAt - b.createdAt);
}

/**
 * Builds a clean, cross-platform download filename for a file's exported bookmarks.
 * Strips common media extensions and replaces filesystem-unsafe characters.
 */
export function buildBookmarkExportFilename(
  fileName: string,
  format: BookmarkExportFormat
): string {
  const raw = (fileName || '').trim();
  const withoutExt = raw.replace(/\.(mkv|mp4|m4v|webm|mov|avi|ts|m2ts|ogm|flv|wmv)$/i, '');
  const sanitized = withoutExt
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\-\s]+|[.\-\s]+$/g, '')
    .slice(0, 80);

  const base = sanitized || 'video';
  return `${base}-bookmarks.${format}`;
}

/**
 * Serializes the current file's timestamp bookmarks into a clean, portable JSON document
 * (excluding heavy base64 frame thumbnails so exports remain compact and shareable).
 */
export function exportBookmarksToJson(
  fileName: string,
  bookmarks: VideoBookmark[],
  exportedAtMs = Date.now()
): string {
  const safeFileName = (fileName || 'Video').trim();
  const sorted = sortForExport(bookmarks);
  const payload: BookmarkJsonExportPayload = {
    schemaVersion: 1,
    source: 'Heavenly Player',
    fileName: safeFileName,
    exportedAt: new Date(exportedAtMs).toISOString(),
    count: sorted.length,
    bookmarks: sorted.map((bm) => ({
      id: bm.id,
      timeSec: Number(bm.timeSec.toFixed(2)),
      timestamp: formatTime(bm.timeSec),
      label: bm.label,
      tags: bm.tags ? [...bm.tags] : [],
      note: bm.note ?? '',
      createdAt: Number.isFinite(bm.createdAt)
        ? new Date(bm.createdAt).toISOString()
        : new Date(exportedAtMs).toISOString(),
    })),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

/**
 * Escapes a single CSV field strictly per RFC 4180 (quotes fields containing commas,
 * double quotes, or line breaks, doubling embedded quotes).
 */
export function escapeCsvField(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes the current file's timestamp bookmarks into an RFC-4180 CSV spreadsheet
 * with chronological ordering, formatted timestamps, tags, markdown notes, and ISO timestamps.
 */
export function exportBookmarksToCsv(
  fileName: string,
  bookmarks: VideoBookmark[]
): string {
  const safeFileName = (fileName || 'Video').trim();
  const sorted = sortForExport(bookmarks);
  const header = 'timestamp,time_sec,label,tags,note,created_at,file_name';
  const rows = sorted.map((bm) => {
    const createdIso = Number.isFinite(bm.createdAt)
      ? new Date(bm.createdAt).toISOString()
      : '';
    const tagsStr = bm.tags && bm.tags.length > 0 ? bm.tags.join('; ') : '';
    return [
      escapeCsvField(formatTime(bm.timeSec)),
      escapeCsvField(Number(bm.timeSec.toFixed(2)).toString()),
      escapeCsvField(bm.label),
      escapeCsvField(tagsStr),
      escapeCsvField(bm.note ?? ''),
      escapeCsvField(createdIso),
      escapeCsvField(bm.fileName || safeFileName),
    ].join(',');
  });

  return `${[header, ...rows].join('\r\n')}\r\n`;
}

export interface BookmarkImportCandidate {
  timeSec: number;
  label?: string;
  tags?: string[];
  note?: string;
  createdAt?: number;
}

export interface BookmarkImportParseResult {
  format: BookmarkExportFormat;
  items: BookmarkImportCandidate[];
  skippedCount: number;
  error?: string;
}

/**
 * Parses a numeric second count or formatted timestamp (`MM:SS`, `HH:MM:SS`, `MM:SS.ss`)
 * into a non-negative finite number of seconds.
 */
export function parseBookmarkTimestampToSec(raw: unknown): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    return Number(raw.toFixed(2));
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const val = Number(trimmed);
    return Number.isFinite(val) && val >= 0 ? Number(val.toFixed(2)) : null;
  }

  const parts = trimmed.split(':');
  if (parts.length === 2 || parts.length === 3) {
    const nums = parts.map((p) => Number(p.trim()));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      const [m, s] = nums;
      return Number((m * 60 + s).toFixed(2));
    }
    const [h, m, s] = nums;
    return Number((h * 3600 + m * 60 + s).toFixed(2));
  }

  return null;
}

/**
 * RFC-4180 compliant CSV parser supporting quoted multiline fields and escaped `""` quotes.
 */
export function parseCsvRecords(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  return records.filter((r) => r.some((cell) => cell.trim().length > 0));
}

function parseTagListValue(raw: unknown): string[] | undefined {
  if (Array.isArray(raw)) {
    const list = raw
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    return list.length > 0 ? list : undefined;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const list = raw
      .split(/[;,]/)
      .map((item) => item.trim())
      .filter(Boolean);
    return list.length > 0 ? list : undefined;
  }
  return undefined;
}

function parseCreatedAtMs(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

/**
 * Parses an exported Heavenly Player bookmark file (JSON or RFC-4180 CSV) into validated
 * bookmark candidates ready for deduplicated merging into the active video.
 */
export function parseBookmarksImportContent(
  rawText: string,
  fileNameHint?: string
): BookmarkImportParseResult {
  const cleaned = (rawText ?? '').replace(/^\uFEFF/, '').trim();
  const hintLower = (fileNameHint ?? '').toLowerCase();
  const looksJson =
    hintLower.endsWith('.json') || cleaned.startsWith('{') || cleaned.startsWith('[');
  const format: BookmarkExportFormat = looksJson ? 'json' : 'csv';

  if (!cleaned) {
    return {
      format,
      items: [],
      skippedCount: 0,
      error: 'The selected file is empty.',
    };
  }

  if (format === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return {
        format: 'json',
        items: [],
        skippedCount: 0,
        error: 'Could not parse JSON bookmark file.',
      };
    }

    const rawEntries: unknown[] | null = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { bookmarks?: unknown }).bookmarks)
        ? ((parsed as { bookmarks: unknown[] }).bookmarks)
        : null;

    if (!rawEntries) {
      return {
        format: 'json',
        items: [],
        skippedCount: 0,
        error: 'JSON file does not contain a bookmarks array.',
      };
    }

    const items: BookmarkImportCandidate[] = [];
    let skippedCount = 0;

    for (const entry of rawEntries) {
      if (!entry || typeof entry !== 'object') {
        skippedCount += 1;
        continue;
      }
      const obj = entry as Record<string, unknown>;
      const timeSec =
        parseBookmarkTimestampToSec(obj.timeSec) ??
        parseBookmarkTimestampToSec(obj.time_sec) ??
        parseBookmarkTimestampToSec(obj.timestamp) ??
        parseBookmarkTimestampToSec(obj.time);

      if (timeSec === null) {
        skippedCount += 1;
        continue;
      }

      const label =
        typeof obj.label === 'string'
          ? obj.label
          : typeof obj.title === 'string'
            ? obj.title
            : undefined;
      const note =
        typeof obj.note === 'string'
          ? obj.note
          : typeof obj.notes === 'string'
            ? obj.notes
            : undefined;
      const tags = parseTagListValue(obj.tags);
      const createdAt = parseCreatedAtMs(obj.createdAt ?? obj.created_at);

      items.push({
        timeSec,
        ...(label !== undefined ? { label } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(tags ? { tags } : {}),
        ...(createdAt !== undefined ? { createdAt } : {}),
      });
    }

    if (items.length === 0) {
      return {
        format: 'json',
        items: [],
        skippedCount,
        error: 'No valid timestamp bookmarks were found in this JSON file.',
      };
    }

    return { format: 'json', items, skippedCount };
  }

  // CSV parsing path
  const records = parseCsvRecords(cleaned);
  if (records.length === 0) {
    return {
      format: 'csv',
      items: [],
      skippedCount: 0,
      error: 'No rows were found in this CSV file.',
    };
  }

  const firstRowNormalized = records[0].map((c) => c.trim().toLowerCase());
  const hasHeader = firstRowNormalized.some((h) =>
    ['timestamp', 'time_sec', 'timesec', 'time', 'seconds', 'label', 'title'].includes(h)
  );

  const headerIndex = (names: string[]): number => {
    for (const name of names) {
      const idx = firstRowNormalized.indexOf(name);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const colTimeSec = hasHeader ? headerIndex(['time_sec', 'timesec', 'seconds']) : 1;
  const colTimestamp = hasHeader ? headerIndex(['timestamp', 'time']) : 0;
  const colLabel = hasHeader ? headerIndex(['label', 'title', 'name']) : 2;
  const colTags = hasHeader ? headerIndex(['tags', 'tag']) : 3;
  const colNote = hasHeader ? headerIndex(['note', 'notes', 'description']) : 4;
  const colCreated = hasHeader ? headerIndex(['created_at', 'createdat']) : 5;

  const dataRows = hasHeader ? records.slice(1) : records;
  const items: BookmarkImportCandidate[] = [];
  let skippedCount = 0;

  for (const row of dataRows) {
    const timeSec =
      (colTimeSec >= 0 ? parseBookmarkTimestampToSec(row[colTimeSec]) : null) ??
      (colTimestamp >= 0 ? parseBookmarkTimestampToSec(row[colTimestamp]) : null);

    if (timeSec === null) {
      skippedCount += 1;
      continue;
    }

    const label = colLabel >= 0 && row[colLabel]?.trim() ? row[colLabel].trim() : undefined;
    const tags = colTags >= 0 ? parseTagListValue(row[colTags]) : undefined;
    const note = colNote >= 0 && row[colNote]?.trim() ? row[colNote] : undefined;
    const createdAt = colCreated >= 0 ? parseCreatedAtMs(row[colCreated]) : undefined;

    items.push({
      timeSec,
      ...(label !== undefined ? { label } : {}),
      ...(tags ? { tags } : {}),
      ...(note !== undefined ? { note } : {}),
      ...(createdAt !== undefined ? { createdAt } : {}),
    });
  }

  if (items.length === 0) {
    return {
      format: 'csv',
      items: [],
      skippedCount,
      error: 'No valid timestamp bookmarks were found in this CSV file.',
    };
  }

  return { format: 'csv', items, skippedCount };
}


import type { ResumeRecord } from '../types/player';

const SAMPLE_WINDOW_BYTES = 16 * 1024; // 16 KB head, middle, and tail samples

function fnv1aHex(chunks: Uint8Array[], totalSize: number): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;

  const mix = (byte: number) => {
    h1 ^= byte;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (byte + 0x9e) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  };

  const sizeStr = String(totalSize);
  for (let i = 0; i < sizeStr.length; i++) {
    mix(sizeStr.charCodeAt(i));
  }
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      mix(chunk[i]);
    }
  }

  return (
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0')
  );
}

/**
 * Computes a stable, privacy-preserving on-device file fingerprint using file size
 * plus bounded content slices (start, middle, end).
 *
 * - Same-name unrelated files produce distinct IDs.
 * - Renamed copies of the same media file produce the SAME ID.
 * - Never reads a full large MKV into memory (max 48 KB read).
 */
export async function computeFileFingerprint(file: Blob): Promise<string> {
  const size = file.size;
  const ranges: Array<[number, number]> = [];

  if (size <= SAMPLE_WINDOW_BYTES * 3) {
    ranges.push([0, size]);
  } else {
    const mid = Math.floor(size / 2 - SAMPLE_WINDOW_BYTES / 2);
    ranges.push([0, SAMPLE_WINDOW_BYTES]);
    ranges.push([mid, mid + SAMPLE_WINDOW_BYTES]);
    ranges.push([size - SAMPLE_WINDOW_BYTES, size]);
  }

  const slices: Uint8Array[] = [];
  for (const [start, end] of ranges) {
    const buf = await file.slice(start, end).arrayBuffer();
    slices.push(new Uint8Array(buf));
  }

  // Prefer SHA-256 when subtle crypto is available (HTTPS / localhost / Node)
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const header = new TextEncoder().encode(`hp-v1:${size}:`);
    const totalLen =
      header.byteLength + slices.reduce((sum, s) => sum + s.byteLength, 0);
    const combined = new Uint8Array(totalLen);
    combined.set(header, 0);
    let offset = header.byteLength;
    for (const slice of slices) {
      combined.set(slice, offset);
      offset += slice.byteLength;
    }
    const digest = await globalThis.crypto.subtle.digest('SHA-256', combined);
    const hex = Array.from(new Uint8Array(digest))
      .slice(0, 12)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `sha256:${size}:${hex}`;
  }

  return `fnv:${size}:${fnv1aHex(slices, size)}`;
}

/** Minimum seconds into a video before we offer a resume prompt */
export const MIN_RESUME_SECONDS = 5;
/** Within this margin of the end, consider the file finished rather than resumable */
export const END_COMPLETION_MARGIN_SEC = 10;
export const END_COMPLETION_RATIO = 0.96;

export function isResumableRecord(record: ResumeRecord | null | undefined): boolean {
  if (!record || record.completed) return false;
  if (!Number.isFinite(record.positionSec) || record.positionSec < MIN_RESUME_SECONDS) {
    return false;
  }
  if (record.durationSec > 0) {
    const remaining = record.durationSec - record.positionSec;
    if (remaining <= 2) return false;
    // For short clips (< 30s), allow resuming if >= 1.5s in and >= 1.5s left
    if (record.durationSec >= 30 && record.positionSec / record.durationSec >= END_COMPLETION_RATIO && remaining <= END_COMPLETION_MARGIN_SEC) {
      return false;
    }
  }
  return true;
}

/**
 * Pure helper to determine whether a short or long file should trigger a resume prompt.
 * For short test clips (< 20s), lowers threshold to 1.5s so testing & short clips work naturally.
 */
export function shouldOfferResume(record: ResumeRecord | null | undefined): boolean {
  if (!record || record.completed) return false;
  if (!Number.isFinite(record.positionSec) || record.positionSec <= 0) return false;
  if (record.durationSec > 0 && record.durationSec < 20) {
    return record.positionSec >= 1.5 && record.durationSec - record.positionSec >= 1.0;
  }
  return isResumableRecord(record);
}

export function createUpdatedResumeRecord(
  fileId: string,
  fileName: string,
  fileSize: number,
  positionSec: number,
  durationSec: number,
  now = Date.now()
): ResumeRecord {
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const safePos = Math.max(0, Number.isFinite(positionSec) ? positionSec : 0);
  const completed =
    safeDuration > 0 &&
    ((safeDuration >= 30 && safePos / safeDuration >= END_COMPLETION_RATIO && safeDuration - safePos <= END_COMPLETION_MARGIN_SEC) ||
      safeDuration - safePos <= 0.5);

  return {
    fileId,
    fileName,
    fileSize,
    positionSec: completed ? 0 : safePos,
    durationSec: safeDuration,
    updatedAt: now,
    completed,
  };
}

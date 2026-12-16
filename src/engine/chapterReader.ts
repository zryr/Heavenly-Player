import type { MediaChapter } from '../types/player';

function readFourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function readUint64AsNumber(view: DataView, offset: number): number {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 4294967296 + lo;
}

/**
 * Parses a Nero `chpl` box inside an MP4 `moov/udta` atom.
 */
function parseChplBox(buf: Uint8Array, start: number, end: number, durationSec: number): MediaChapter[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (end - start < 9) return [];

  const version = view.getUint8(start);
  let pos = start + 4; // version(1) + flags(3)
  if (version === 1) {
    pos += 4; // reserved 4 bytes in version 1
  }
  if (pos >= end) return [];

  const count = view.getUint8(pos);
  pos += 1;

  const decoder = new TextDecoder('utf-8');
  const raw: Array<{ start: number; title: string }> = [];

  for (let i = 0; i < count && pos + 9 <= end; i++) {
    // Timestamp is in 100-nanosecond units (10,000,000 ticks per second)
    const ticks = readUint64AsNumber(view, pos);
    pos += 8;
    const strLen = view.getUint8(pos);
    pos += 1;
    if (pos + strLen > end) break;
    const title = decoder.decode(buf.subarray(pos, pos + strLen)).trim();
    pos += strLen;
    raw.push({
      start: ticks / 10_000_000,
      title,
    });
  }

  raw.sort((a, b) => a.start - b.start);

  return raw.map((ch, idx) => ({
    title: ch.title,
    start: ch.start,
    end: idx + 1 < raw.length ? raw[idx + 1].start : durationSec,
  }));
}

function findChplInBuffer(
  buf: Uint8Array,
  start: number,
  end: number,
  durationSec: number,
  depth = 0
): MediaChapter[] {
  if (depth > 5) return [];
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = start;

  while (offset + 8 <= end) {
    let size = view.getUint32(offset, false);
    const type = readFourCC(view, offset + 4);
    let headerSize = 8;

    if (size === 1 && offset + 16 <= end) {
      size = readUint64AsNumber(view, offset + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    if (size < headerSize || offset + size > end) break;
    const boxEnd = offset + size;

    if (type === 'chpl') {
      const parsed = parseChplBox(buf, offset + headerSize, boxEnd, durationSec);
      if (parsed.length > 0) return parsed;
    } else if (type === 'moov' || type === 'udta') {
      const nested = findChplInBuffer(buf, offset + headerSize, boxEnd, durationSec, depth + 1);
      if (nested.length > 0) return nested;
    }

    offset = boxEnd;
  }
  return [];
}

/**
 * Lightweight bounded local MP4 chapter reader (supports Nero `chpl` chapters written by FFmpeg/MP4Box).
 * Reads only the leading/trailing `moov` header slices without loading large video payloads into RAM.
 */
export async function extractLocalMp4Chapters(
  file: Blob,
  durationSec: number
): Promise<MediaChapter[]> {
  try {
    const maxChunk = 2 * 1024 * 1024; // 2 MB bounded window
    // 1. Check leading slice (faststart MP4s put moov at start)
    const headLen = Math.min(file.size, maxChunk);
    const headBuf = new Uint8Array(await file.slice(0, headLen).arrayBuffer());
    const fromHead = findChplInBuffer(headBuf, 0, headBuf.length, durationSec);
    if (fromHead.length > 0) return fromHead;

    // 2. If file is larger than 2 MB, check trailing slice (standard MP4s put moov at end)
    if (file.size > maxChunk) {
      const tailStart = Math.max(0, file.size - maxChunk);
      const tailBuf = new Uint8Array(await file.slice(tailStart, file.size).arrayBuffer());
      // Scan for 'chpl' atom signature in tail buffer if moov header started slightly earlier
      const fromTail = findChplInBuffer(tailBuf, 0, tailBuf.length, durationSec);
      if (fromTail.length > 0) return fromTail;

      // Direct bounded scan for 4-byte 'chpl' box inside tail slice
      const view = new DataView(tailBuf.buffer, tailBuf.byteOffset, tailBuf.byteLength);
      for (let i = 4; i + 12 < tailBuf.length; i++) {
        if (
          tailBuf[i] === 0x63 &&
          tailBuf[i + 1] === 0x68 &&
          tailBuf[i + 2] === 0x70 &&
          tailBuf[i + 3] === 0x6c
        ) {
          const boxSize = view.getUint32(i - 4, false);
          if (boxSize >= 12 && i - 4 + boxSize <= tailBuf.length) {
            const parsed = parseChplBox(tailBuf, i + 4, i - 4 + boxSize, durationSec);
            if (parsed.length > 0) return parsed;
          }
        }
      }
    }
  } catch {
    // Non-fatal: MP4 simply has no readable chpl chapters
  }
  return [];
}

import type { EmbeddedFontAsset } from '../types/player';

export interface ExtractedMkvSubTrack {
  trackNumber: number;
  format: 'ass' | 'ssa' | 'srt' | 'vtt';
  language?: string;
  trackName?: string;
  content: string;
}

export interface MkvExtractionResult {
  tracks: ExtractedMkvSubTrack[];
  fonts: EmbeddedFontAsset[];
  bytesRead: number;
  readCount: number;
}

function parseRangeHeader(
  rangeHeader: string | null,
  totalSize: number
): { start: number; end: number } | null {
  if (!rangeHeader) return null;
  const m = rangeHeader.match(/bytes=(\d*)-(\d*)/i);
  if (!m) return null;
  const startRaw = m[1];
  const endRaw = m[2];
  if (startRaw === '' && endRaw !== '') {
    const suffix = Number(endRaw);
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }
  const start = Number(startRaw || 0);
  const end = endRaw === '' ? totalSize - 1 : Math.min(totalSize - 1, Number(endRaw));
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
    return null;
  }
  return { start, end };
}

/**
 * Extracts embedded ASS/SRT/VTT subtitle tracks and Matroska attached fonts
 * directly from a local MKV File/Blob using bounded Blob.slice() range reads.
 * Makes ZERO network requests.
 */
export async function extractMkvSubtitlesAndFonts(
  file: Blob,
  signal?: AbortSignal
): Promise<MkvExtractionResult> {
  const totalSize = file.size;
  let bytesRead = 0;
  let readCount = 0;

  const localBlobFetch: typeof globalThis.fetch = async (
    _input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    if (signal?.aborted) {
      throw new DOMException('Extraction aborted', 'AbortError');
    }

    const method = (init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(init?.headers);
    const rangeHeader = headers.get('Range') ?? headers.get('range');

    if (method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(totalSize),
          'Content-Type': 'video/x-matroska',
        },
      });
    }

    const parsed = parseRangeHeader(rangeHeader, totalSize);
    if (parsed) {
      const length = parsed.end - parsed.start + 1;
      const slice = file.slice(parsed.start, parsed.end + 1);
      const buf = await slice.arrayBuffer();
      bytesRead += buf.byteLength;
      readCount += 1;
      return new Response(buf, {
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
          'Content-Length': String(length),
          'Content-Type': 'video/x-matroska',
        },
      });
    }

    // Bounded safety: avoid full-file read for huge files if Range wasn't sent
    const cappedEnd = Math.min(totalSize, 4 * 1024 * 1024);
    const buf = await file.slice(0, cappedEnd).arrayBuffer();
    bytesRead += buf.byteLength;
    readCount += 1;
    return new Response(buf, {
      status: 200,
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Length': String(buf.byteLength),
        'Content-Type': 'video/x-matroska',
      },
    });
  };

  const { extractSubtitles } = await import('@cryguy/mkv-subtitle-extractor');
  const results = await extractSubtitles('https://local.heavenly.internal/file.mkv', {
    fetch: localBlobFetch,
    allowFullDownload: false,
    concurrency: 1,
    verbose: false,
  });

  if (signal?.aborted) {
    throw new DOMException('Extraction aborted', 'AbortError');
  }

  const decoder = new TextDecoder('utf-8');
  const tracks: ExtractedMkvSubTrack[] = [];
  const fontMap = new Map<string, EmbeddedFontAsset>();

  for (const item of results) {
    const content = decoder.decode(item.output.subtitle);
    tracks.push({
      trackNumber: item.metadata.trackNumber,
      format: item.type,
      language: item.metadata.language,
      trackName: item.metadata.trackName,
      content,
    });

    if (item.output.fonts) {
      for (const f of item.output.fonts) {
        if (!fontMap.has(f.name) && f.data && f.data.byteLength > 0) {
          fontMap.set(f.name, {
            name: f.name,
            sizeBytes: f.data.byteLength,
            data: f.data,
          });
        }
      }
    }
  }

  return {
    tracks,
    fonts: Array.from(fontMap.values()),
    bytesRead,
    readCount,
  };
}

/**
 * Pure media URL, magnet URI, and BitTorrent (.torrent bencode) parsing helpers.
 * Zero external dependencies — deterministic and unit-tested.
 */

export type MediaProtocolKind = 'hls' | 'dash' | 'direct';

export type ParsedMediaLink =
  | {
      kind: 'http-media';
      url: string;
      displayName: string;
      protocol: MediaProtocolKind;
      fileId: string;
    }
  | {
      kind: 'magnet';
      rawUri: string;
      infoHash: string;
      displayName: string;
      trackers: string[];
      webSeeds: string[];
      fileId: string;
    }
  | {
      kind: 'invalid';
      rawInput: string;
      reason: string;
    };

export interface TorrentFileEntry {
  index: number;
  path: string;
  sizeBytes: number;
  isVideo: boolean;
}

export interface ParsedTorrentMetadata {
  name: string;
  infoHash: string | null;
  totalSizeBytes: number;
  files: TorrentFileEntry[];
  trackers: string[];
  webSeeds: string[];
  magnetUri: string | null;
}

const VIDEO_EXT_RE = /\.(mkv|mp4|m4v|webm|mov|avi|ts|m2ts|ogm|flv|mpg|mpeg|wmv)$/i;

function fnv1aStringHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch & 0xff;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ((ch >>> 8) ^ (ch + 0x9e)) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function deriveDisplayNameFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last) {
      const decoded = decodeURIComponent(last).trim();
      if (decoded) return decoded;
    }
    return parsed.hostname || 'Network stream';
  } catch {
    return 'Network stream';
  }
}

export function detectHttpMediaProtocol(rawUrl: string): MediaProtocolKind {
  try {
    const parsed = new URL(rawUrl);
    const lowerPath = parsed.pathname.toLowerCase();
    const lowerFull = rawUrl.toLowerCase();
    if (lowerPath.endsWith('.m3u8') || lowerFull.includes('format=m3u8')) return 'hls';
    if (lowerPath.endsWith('.mpd') || lowerFull.includes('format=mpd')) return 'dash';
  } catch {
    // ignore
  }
  return 'direct';
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Parses an HTTP(S) media link or a BitTorrent magnet URI into a structured descriptor.
 */
export function parseMediaLinkInput(rawInput: string): ParsedMediaLink {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      kind: 'invalid',
      rawInput,
      reason: 'Paste a direct video URL (.mp4, .mkv, .m3u8, .mpd) or a magnet:? link.',
    };
  }

  // Magnet URI handling
  if (/^magnet:/i.test(trimmed)) {
    const queryIdx = trimmed.indexOf('?');
    if (queryIdx === -1) {
      return {
        kind: 'invalid',
        rawInput,
        reason: 'This magnet link is missing its query parameters (xt=urn:btih:…).',
      };
    }

    const params = new URLSearchParams(trimmed.slice(queryIdx + 1));
    const xts = params.getAll('xt');
    let infoHash = '';
    for (const xt of xts) {
      const m = xt.match(/^urn:btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})$/i);
      if (m) {
        infoHash = m[1].toLowerCase();
        break;
      }
      const m2 = xt.match(/^urn:btmh:1220([a-fA-F0-9]{64})$/i);
      if (m2) {
        infoHash = m2[1].toLowerCase();
        break;
      }
    }

    if (!infoHash) {
      return {
        kind: 'invalid',
        rawInput,
        reason: 'Could not find a valid BitTorrent infohash (urn:btih:…) in this magnet link.',
      };
    }

    const dn = (params.get('dn') || '').trim();
    const displayName = dn || `Torrent ${infoHash.slice(0, 10)}`;
    const trackers = Array.from(new Set(params.getAll('tr').map((t) => t.trim()).filter(Boolean)));
    const webSeeds = Array.from(
      new Set(
        [...params.getAll('ws'), ...params.getAll('as')]
          .map((w) => w.trim())
          .filter((w) => isSafeHttpUrl(w))
      )
    );

    return {
      kind: 'magnet',
      rawUri: trimmed,
      infoHash,
      displayName,
      trackers,
      webSeeds,
      fileId: `magnet:${infoHash}`,
    };
  }

  // HTTP / HTTPS / Blob media URL handling
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:' && u.protocol !== 'blob:') {
      return {
        kind: 'invalid',
        rawInput,
        reason: 'Only http://, https://, and magnet: links are supported.',
      };
    }
    const normalizedUrl = u.href;
    const protocol = detectHttpMediaProtocol(normalizedUrl);
    const displayName = deriveDisplayNameFromUrl(normalizedUrl);
    return {
      kind: 'http-media',
      url: normalizedUrl,
      displayName,
      protocol,
      fileId: `url:${fnv1aStringHash(normalizedUrl)}`,
    };
  } catch {
    return {
      kind: 'invalid',
      rawInput,
      reason: 'Enter a valid https:// video link or magnet:?xt=urn:btih:… URI.',
    };
  }
}

/**
 * Resolves a user-configured Torrent HTTP Stream Bridge URL template
 * (e.g. "http://127.0.0.1:8090/stream?link={magnet}&index={index}") into a playable HTTP(S) URL.
 */
export function resolveTorrentBridgeUrl(
  bridgeTemplate: string,
  magnetOrHash: string,
  fileIndex = 0
): string | null {
  const tpl = bridgeTemplate.trim();
  if (!tpl) return null;

  let resolved: string;
  if (tpl.includes('{magnet}') || tpl.includes('{url}') || tpl.includes('{hash}')) {
    const hashMatch = magnetOrHash.match(/btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
    const hash = hashMatch ? hashMatch[1] : magnetOrHash;
    resolved = tpl
      .replace(/\{magnet\}/g, encodeURIComponent(magnetOrHash))
      .replace(/\{url\}/g, encodeURIComponent(magnetOrHash))
      .replace(/\{hash\}/g, encodeURIComponent(hash))
      .replace(/\{index\}/g, String(Math.max(0, Math.floor(fileIndex))));
  } else {
    // Allow shorthand base endpoint like "http://127.0.0.1:8090/stream?link="
    const sep = tpl.includes('?') ? (tpl.endsWith('?') || tpl.endsWith('&') || tpl.endsWith('=') ? '' : '&link=') : '?link=';
    resolved = `${tpl}${sep}${encodeURIComponent(magnetOrHash)}`;
  }

  return isSafeHttpUrl(resolved) ? resolved : null;
}

/* ========================== PURE BENCODE PARSER FOR .TORRENT FILES ========================== */

type BencodeValue =
  | number
  | Uint8Array
  | BencodeValue[]
  | { [key: string]: BencodeValue };

const utf8Decoder = new TextDecoder('utf-8');

function decodeBencodeAt(
  buf: Uint8Array,
  offset: number,
  infoSliceOut: { start: number; end: number } | null
): { value: BencodeValue; nextOffset: number } {
  if (offset >= buf.length) {
    throw new Error('Unexpected end of torrent file');
  }
  const ch = buf[offset];

  // Integer: i<digits>e
  if (ch === 0x69 /* 'i' */) {
    const endIdx = buf.indexOf(0x65 /* 'e' */, offset + 1);
    if (endIdx === -1) throw new Error('Unterminated bencode integer');
    const numStr = utf8Decoder.decode(buf.subarray(offset + 1, endIdx));
    const num = Number(numStr);
    if (!Number.isFinite(num)) throw new Error('Invalid bencode integer');
    return { value: num, nextOffset: endIdx + 1 };
  }

  // List: l<items>e
  if (ch === 0x6c /* 'l' */) {
    const arr: BencodeValue[] = [];
    let pos = offset + 1;
    while (pos < buf.length && buf[pos] !== 0x65 /* 'e' */) {
      const item = decodeBencodeAt(buf, pos, null);
      arr.push(item.value);
      pos = item.nextOffset;
    }
    if (pos >= buf.length) throw new Error('Unterminated bencode list');
    return { value: arr, nextOffset: pos + 1 };
  }

  // Dict: d<key><val>...e
  if (ch === 0x64 /* 'd' */) {
    const obj: Record<string, BencodeValue> = {};
    let pos = offset + 1;
    while (pos < buf.length && buf[pos] !== 0x65 /* 'e' */) {
      const keyRes = decodeBencodeAt(buf, pos, null);
      if (!(keyRes.value instanceof Uint8Array)) {
        throw new Error('Invalid bencode dictionary key');
      }
      const key = utf8Decoder.decode(keyRes.value);
      const valStart = keyRes.nextOffset;
      const valRes = decodeBencodeAt(buf, valStart, null);
      if (key === 'info' && infoSliceOut && infoSliceOut.end === 0) {
        infoSliceOut.start = valStart;
        infoSliceOut.end = valRes.nextOffset;
      }
      obj[key] = valRes.value;
      pos = valRes.nextOffset;
    }
    if (pos >= buf.length) throw new Error('Unterminated bencode dictionary');
    return { value: obj, nextOffset: pos + 1 };
  }

  // Byte string: <len>:<bytes>
  if (ch >= 0x30 && ch <= 0x39) {
    const colonIdx = buf.indexOf(0x3a /* ':' */, offset);
    if (colonIdx === -1) throw new Error('Invalid bencode byte string');
    const len = Number(utf8Decoder.decode(buf.subarray(offset, colonIdx)));
    if (!Number.isInteger(len) || len < 0 || colonIdx + 1 + len > buf.length) {
      throw new Error('Out-of-bounds bencode byte string');
    }
    const start = colonIdx + 1;
    return {
      value: buf.subarray(start, start + len),
      nextOffset: start + len,
    };
  }

  throw new Error(`Unexpected bencode token 0x${ch.toString(16)} at offset ${offset}`);
}

function asString(v: BencodeValue | undefined): string {
  if (v instanceof Uint8Array) return utf8Decoder.decode(v);
  return '';
}

function asDict(v: BencodeValue | undefined): Record<string, BencodeValue> | null {
  if (v && typeof v === 'object' && !(v instanceof Uint8Array) && !Array.isArray(v)) {
    return v as Record<string, BencodeValue>;
  }
  return null;
}

/**
 * Parses a local `.torrent` file buffer and computes its SHA-1 infohash (when WebCrypto is available)
 * along with display name, file list, trackers, HTTP WebSeeds (`url-list`), and reconstructed magnet URI.
 */
export async function parseTorrentBytes(
  bytes: Uint8Array,
  fallbackName = 'Torrent file'
): Promise<ParsedTorrentMetadata> {
  const infoSlice = { start: 0, end: 0 };
  const rootRes = decodeBencodeAt(bytes, 0, infoSlice);
  const root = asDict(rootRes.value);
  if (!root) {
    throw new Error('Torrent root is not a valid dictionary');
  }

  const info = asDict(root.info);
  const name = (asString(info?.['name.utf-8']) || asString(info?.name) || fallbackName).trim();

  // Compute real SHA-1 infohash from raw bencoded `info` bytes
  let infoHash: string | null = null;
  if (
    infoSlice.end > infoSlice.start &&
    typeof globalThis.crypto !== 'undefined' &&
    globalThis.crypto.subtle
  ) {
    try {
      const infoBytes = bytes.slice(infoSlice.start, infoSlice.end);
      const digest = await globalThis.crypto.subtle.digest('SHA-1', infoBytes);
      infoHash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      infoHash = null;
    }
  }

  // Extract files (single-file or multi-file torrent)
  const files: TorrentFileEntry[] = [];
  let totalSizeBytes = 0;

  if (info && Array.isArray(info.files)) {
    let idx = 0;
    for (const rawEntry of info.files) {
      const fdict = asDict(rawEntry);
      if (!fdict) continue;
      const len = typeof fdict.length === 'number' ? fdict.length : 0;
      const pathArr = Array.isArray(fdict['path.utf-8'])
        ? fdict['path.utf-8']
        : Array.isArray(fdict.path)
        ? fdict.path
        : [];
      const relPath = pathArr.map((seg) => asString(seg)).filter(Boolean).join('/') || `File ${idx + 1}`;
      totalSizeBytes += len;
      files.push({
        index: idx,
        path: relPath,
        sizeBytes: len,
        isVideo: VIDEO_EXT_RE.test(relPath),
      });
      idx += 1;
    }
  } else if (info) {
    const len = typeof info.length === 'number' ? info.length : 0;
    totalSizeBytes = len;
    files.push({
      index: 0,
      path: name,
      sizeBytes: len,
      isVideo: VIDEO_EXT_RE.test(name),
    });
  }

  // Trackers
  const trackerSet = new Set<string>();
  const singleAnnounce = asString(root.announce).trim();
  if (singleAnnounce) trackerSet.add(singleAnnounce);
  if (Array.isArray(root['announce-list'])) {
    for (const tier of root['announce-list']) {
      if (Array.isArray(tier)) {
        for (const item of tier) {
          const url = asString(item).trim();
          if (url) trackerSet.add(url);
        }
      } else {
        const url = asString(tier).trim();
        if (url) trackerSet.add(url);
      }
    }
  }

  // HTTP WebSeeds (BEP-19 url-list)
  const webSeedSet = new Set<string>();
  const urlList = root['url-list'];
  if (urlList instanceof Uint8Array) {
    const s = asString(urlList).trim();
    if (isSafeHttpUrl(s)) webSeedSet.add(s);
  } else if (Array.isArray(urlList)) {
    for (const item of urlList) {
      const s = asString(item).trim();
      if (isSafeHttpUrl(s)) webSeedSet.add(s);
    }
  }

  const trackers = Array.from(trackerSet);
  const webSeeds = Array.from(webSeedSet);

  let magnetUri: string | null = null;
  if (infoHash) {
    const qs = new URLSearchParams();
    qs.set('dn', name);
    for (const tr of trackers.slice(0, 6)) {
      qs.append('tr', tr);
    }
    for (const ws of webSeeds.slice(0, 3)) {
      qs.append('ws', ws);
    }
    magnetUri = `magnet:?xt=urn:btih:${infoHash}&${qs.toString()}`;
  }

  return {
    name,
    infoHash,
    totalSizeBytes,
    files,
    trackers,
    webSeeds,
    magnetUri,
  };
}

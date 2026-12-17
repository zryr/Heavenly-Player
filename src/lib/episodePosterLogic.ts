import {
  parseFallbackSeasonEpisodeFromFilename,
  type SeasonEpisodeEntry,
  type SeasonEpisodeGroup,
} from './folderLogic';
import type { EpisodeQueueItem, EpisodesViewMode, ResumeRecord } from '../types/player';
import { formatTime } from './format';

export const DEFAULT_POSTER_CACHE_LIMIT = 64;
export const POSTER_MAX_WIDTH = 320;
export const POSTER_MAX_HEIGHT = 180;

/**
 * Normalizes a persisted episode browser view mode safely.
 */
export function normalizeEpisodesViewMode(raw: unknown): EpisodesViewMode {
  return raw === 'grid' ? 'grid' : 'list';
}

/**
 * Computes a representative non-black sample timestamp (in seconds) for generating
 * a local episode poster frame.
 * - Avoids exact 0.0s fade-in frames and final black credits.
 * - For full-length episodes (~24m), samples around ~12s (opening scene / title establishing shot).
 * - For short clips (e.g. 5–30s), samples ~18–25% into the clip, clamped safely inside bounds.
 */
export function computePosterSampleTime(durationSec: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  if (durationSec <= 1.2) return Math.max(0, Number((durationSec * 0.35).toFixed(2)));

  const ratioTarget = durationSec < 60 ? durationSec * 0.22 : durationSec * 0.14;
  const preferred = Math.min(12, Math.max(0.8, ratioTarget));
  const safeMax = Math.max(0.2, durationSec - 0.35);
  return Number(Math.min(safeMax, preferred).toFixed(2));
}

/**
 * Computes aspect-preserving 16:9-bounded poster dimensions for canvas capture.
 */
export function computePosterDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxWidth = POSTER_MAX_WIDTH,
  maxHeight = POSTER_MAX_HEIGHT
): { width: number; height: number } {
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) || sourceWidth <= 0 || sourceHeight <= 0) {
    return { width: maxWidth, height: maxHeight };
  }
  const scale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight, 1);
  const width = Math.max(48, Math.round((sourceWidth * scale) / 2) * 2);
  const height = Math.max(28, Math.round((sourceHeight * scale) / 2) * 2);
  return { width, height };
}

/**
 * Stable lookup key for in-memory episode poster caching.
 */
export function getEpisodePosterCacheKey(ep: Pick<EpisodeQueueItem, 'id' | 'fileId' | 'fileName' | 'fileSize'>): string {
  return ep.fileId || `${ep.id}::${ep.fileSize}`;
}

export interface EpisodeMetadataPosterInput {
  url: string;
  kind: 'episode' | 'series';
}

/**
 * Resolves the best available thumbnail poster URL for an episode:
 * 1. Official per-episode AniList/MAL preview thumbnail (`metadataPoster.kind === 'episode'`)
 * 2. Saved exact-frame resume thumbnail (`resumeMap[ep.fileId].thumbnailDataUrl`)
 * 3. Lazily sampled local frame from `EpisodePosterSampler`
 * 4. Series-level AniList/MAL banner or cover fallback (`metadataPoster.kind === 'series'`)
 * 5. `null` (render styled CSS fallback poster)
 */
export function resolveEpisodePosterUrl(
  ep: Pick<EpisodeQueueItem, 'id' | 'fileId' | 'fileName' | 'fileSize'>,
  resumeMap: Record<string, ResumeRecord>,
  sampledPosters: Record<string, string | null | undefined>,
  metadataPoster?: EpisodeMetadataPosterInput | null
): string | null {
  if (
    metadataPoster?.kind === 'episode' &&
    typeof metadataPoster.url === 'string' &&
    metadataPoster.url.startsWith('https://')
  ) {
    return metadataPoster.url;
  }
  if (ep.fileId) {
    const saved = resumeMap[ep.fileId]?.thumbnailDataUrl;
    if (typeof saved === 'string' && saved.startsWith('data:image/')) {
      return saved;
    }
  }
  const key = getEpisodePosterCacheKey(ep);
  const sampled = sampledPosters[key];
  if (typeof sampled === 'string' && sampled.startsWith('data:image/')) {
    return sampled;
  }
  if (
    metadataPoster?.kind === 'series' &&
    typeof metadataPoster.url === 'string' &&
    metadataPoster.url.startsWith('https://')
  ) {
    return metadataPoster.url;
  }
  return null;
}

function extractSpecialTrailingTitle(fileName: string): string | null {
  const withoutExt = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  const m = withoutExt.match(
    /(?:^|[\s._\-\[\(])(?:OVA|OAD|ONA|SP|Special|NCOP|NCED|PV|CM|Recap)[._\s-]*\d{0,2}(?:$|[\s._\-\]\)])(.*)$/i
  );
  if (!m?.[1]) return null;
  const cleaned = m[1]
    .replace(/\[[0-9A-Fa-f]{8}\]/g, ' ')
    .replace(/\b(?:2160p|1080p|720p|480p|HEVC|x264|x265|AAC|FLAC|WEB-?DL|BluRay)\b.*$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/^[\s._\-–—:]+|[\s._\-–—:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || null;
}

/**
 * Shared title & episode code formatter used by both List rows and Grid poster cards.
 * - Inside season groups, surfaces the specific episode subtitle (e.g. "The Journeys End")
 *   rather than repeating only the series name on every card.
 * - Falls back cleanly to series name or "Episode N" when no trailing episode title exists.
 */
export function formatEpisodeCardDisplay(
  entry: SeasonEpisodeEntry,
  indexInGroup: number,
  inSeasonGroup: boolean,
  metadataEpisodeTitle?: string | null
): {
  code: string;
  title: string;
  seasonShort: string | null;
} {
  const { item: ep, queueIndex: idx } = entry;
  const code =
    ep.isSpecial
      ? ep.episode !== null
        ? `SP${String(ep.episode).padStart(2, '0')}`
        : ep.episodeBadge || 'SP'
      : ep.episode !== null
        ? `E${String(ep.episode).padStart(2, '0')}`
        : String(inSeasonGroup ? indexInGroup + 1 : idx + 1).padStart(2, '0');

  const seasonShort =
    ep.isSpecial
      ? ep.seasonLabel || 'Special'
      : ep.season !== null && ep.season > 0
        ? `S${String(ep.season).padStart(2, '0')}`
        : null;

  const fallbackMeta = parseFallbackSeasonEpisodeFromFilename(ep.fileName);
  const localSubtitle = ep.isSpecial
    ? extractSpecialTrailingTitle(ep.fileName)
    : fallbackMeta.episodeTitle;
  const cleanedMetaTitle = metadataEpisodeTitle?.trim() || null;
  const episodeSubtitle = localSubtitle || (!ep.isSpecial ? cleanedMetaTitle : null);

  let baseTitle = ep.displayLabel;
  if (ep.episode !== null && !ep.isSpecial && ep.episodeBadge) {
    const stripped = ep.displayLabel
      .replace(
        new RegExp(`\\s*—\\s*${ep.episodeBadge.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
        ''
      )
      .trim();
    if (stripped) baseTitle = stripped;
  }

  let title = baseTitle;
  if (episodeSubtitle) {
    if (inSeasonGroup) {
      title = episodeSubtitle;
    } else if (baseTitle && baseTitle.toLowerCase() !== episodeSubtitle.toLowerCase()) {
      title = `${baseTitle} — ${episodeSubtitle}`;
    } else {
      title = episodeSubtitle;
    }
  } else if (inSeasonGroup && ep.episode !== null && !ep.isSpecial && !baseTitle) {
    title = `Episode ${ep.episode}`;
  }

  return { code, title, seasonShort };
}

export interface EpisodeFilterContext {
  resumeMap?: Record<string, ResumeRecord>;
  currentIndex?: number;
  metadataTitlesByEpisodeId?: Record<string, string>;
}

export interface EpisodeMatchSegment {
  text: string;
  matched: boolean;
}

/**
 * Filters grouped episodes by a multi-token search query matching:
 * - Episode title, display label, and filename
 * - Flexible episode & season numbers (`2`, `#2`, `02`, `e2`, `e02`, `ep2`, `ep02`,
 *   `episode 2`, `s1`, `s01`, `s1e2`, `s01e02`, `1x02`, `1x2`, `sp1`, `sp01`)
 * - Queue position (`#3`, `3`) when a file has no extracted episode number
 * - Optional playback status keywords (`playing`, `watched`, `unwatched`, `resume`, `in-progress`)
 */
export function filterEpisodeGroupsByQuery(
  groups: SeasonEpisodeGroup[],
  query: string,
  context?: EpisodeFilterContext
): SeasonEpisodeGroup[] {
  // Normalize compound number phrases so "ep 2", "episode 02", "season 2", "sp 1" stay bound
  const normalizedQuery = query
    .trim()
    .toLowerCase()
    .replace(/\b(?:episode|ep\.?)\s*#?\s*(\d+)\b/g, 'ep$1')
    .replace(/\bseason\s*#?\s*(\d+)\b/g, 's$1')
    .replace(/\b(?:special|sp\.?)\s*#?\s*(\d+)\b/g, 'sp$1')
    .replace(/#\s+(\d+)\b/g, '#$1');

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

  if (tokens.length === 0) return groups;

  const resumeMap = context?.resumeMap;
  const currentIndex = context?.currentIndex;

  const STRUCTURED_NUMBER_RE = /^(?:s\d+e\d+|\d+x\d+|(?:ep|sp|e|s|#)\d+)$/;
  const EXACT_STATUS_KEYWORDS = new Set([
    'playing',
    'current',
    'watched',
    'completed',
    'unwatched',
    'resume',
    'in-progress',
    'started',
  ]);

  const filtered: SeasonEpisodeGroup[] = [];
  for (const group of groups) {
    const matchingItems = group.items.filter((entry, indexInGroup) => {
      const { item: ep, queueIndex } = entry;
      const exactNumTokens = new Set<string>();
      const textNumHints: string[] = [];

      if (ep.episode !== null) {
        const epNum = String(ep.episode);
        const epPad = epNum.padStart(2, '0');
        for (const t of [
          `#${epNum}`,
          `#${epPad}`,
          `e${epNum}`,
          `e${epPad}`,
          `ep${epNum}`,
          `ep${epPad}`,
        ]) {
          exactNumTokens.add(t);
        }
        textNumHints.push(epNum, epPad, `e${epPad}`, `ep${epPad}`);
        if (ep.isSpecial) {
          exactNumTokens.add(`sp${epNum}`);
          exactNumTokens.add(`sp${epPad}`);
          textNumHints.push(`sp${epPad}`, 'special', 'sp');
        }
      } else {
        const pos = String(queueIndex + 1);
        const posPad = pos.padStart(2, '0');
        for (const t of [`#${pos}`, `#${posPad}`, `e${pos}`, `e${posPad}`, `ep${pos}`, `ep${posPad}`]) {
          exactNumTokens.add(t);
        }
        textNumHints.push(pos, posPad);
        if (ep.isSpecial) {
          textNumHints.push('special', 'sp');
        }
      }

      if (ep.season !== null && ep.season > 0) {
        const sNum = String(ep.season);
        const sPad = sNum.padStart(2, '0');
        exactNumTokens.add(`s${sNum}`);
        exactNumTokens.add(`s${sPad}`);
        textNumHints.push(`s${sPad}`, `season ${sNum}`);
        if (ep.episode !== null) {
          const epNum = String(ep.episode);
          const epPad = epNum.padStart(2, '0');
          for (const t of [
            `s${sNum}e${epNum}`,
            `s${sNum}e${epPad}`,
            `s${sPad}e${epNum}`,
            `s${sPad}e${epPad}`,
            `${sNum}x${epNum}`,
            `${sNum}x${epPad}`,
            `${sPad}x${epNum}`,
            `${sPad}x${epPad}`,
          ]) {
            exactNumTokens.add(t);
          }
          textNumHints.push(`s${sPad}e${epPad}`);
        }
      }

      // Include cleaned episode display title & fetched AniList/MAL title so queries match both
      const fetchedEpTitle = context?.metadataTitlesByEpisodeId?.[ep.id] ?? null;
      const display = formatEpisodeCardDisplay(
        entry,
        indexInGroup,
        groups.length > 1,
        fetchedEpTitle
      );

      const statusSet = new Set<string>();
      if (resumeMap !== undefined || currentIndex !== undefined) {
        const isCurrent = currentIndex !== undefined && queueIndex === currentIndex;
        const resumeRec = ep.fileId && resumeMap ? resumeMap[ep.fileId] : undefined;
        const hasProgress = Boolean(
          resumeRec && !resumeRec.completed && resumeRec.positionSec >= 1 && resumeRec.durationSec > 0
        );
        if (isCurrent) {
          statusSet.add('playing');
          statusSet.add('current');
        }
        if (resumeRec?.completed) {
          statusSet.add('watched');
          statusSet.add('completed');
        } else {
          statusSet.add('unwatched');
          if (hasProgress) {
            statusSet.add('resume');
            statusSet.add('in-progress');
            statusSet.add('started');
          }
        }
      }

      const textHaystack = [
        display.title,
        display.code,
        fetchedEpTitle ?? '',
        ep.displayLabel,
        ep.fileName,
        ep.episodeBadge ?? '',
        ep.partLabel ?? '',
        group.label,
        group.shortLabel,
        ...textNumHints,
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((tok) => {
        // Exact status keyword matching prevents "watched" from matching "unwatched"
        if (EXACT_STATUS_KEYWORDS.has(tok) && (resumeMap !== undefined || currentIndex !== undefined)) {
          return statusSet.has(tok) || textHaystack.includes(tok);
        }
        // Structured episode/season codes (e2, ep02, #2, s2, s2e1, 2x01, sp1) match exact tokens
        // unless typing a leading zero prefix like "e0" / "s0"
        if (STRUCTURED_NUMBER_RE.test(tok)) {
          if (/^(?:ep|sp|e|s|#)0+$/.test(tok)) {
            for (const candidate of exactNumTokens) {
              if (candidate.startsWith(tok)) return true;
            }
            return textHaystack.includes(tok);
          }
          return exactNumTokens.has(tok);
        }
        return textHaystack.includes(tok);
      });
    });

    if (matchingItems.length > 0) {
      filtered.push({
        ...group,
        items: matchingItems,
      });
    }
  }

  return filtered;
}

/**
 * Splits episode title or filename text into safe highlighted segments for a live search query.
 * Merges overlapping token matches cleanly without raw HTML injection.
 */
export function splitEpisodeMatchSegments(text: string, query: string): EpisodeMatchSegment[] {
  if (!text) return [];
  const rawTokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((tok) => tok.replace(/^#/, ''))
    .filter((tok) => tok.length > 0);

  if (rawTokens.length === 0) {
    return [{ text, matched: false }];
  }

  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];

  for (const tok of rawTokens) {
    let from = 0;
    while (from < lower.length) {
      const idx = lower.indexOf(tok, from);
      if (idx === -1) break;
      ranges.push([idx, idx + tok.length]);
      from = idx + tok.length;
    }
  }

  if (ranges.length === 0) {
    return [{ text, matched: false }];
  }

  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && start <= prev[1]) {
      prev[1] = Math.max(prev[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  const segments: EpisodeMatchSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), matched: false });
    }
    segments.push({ text: text.slice(start, end), matched: true });
    cursor = end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matched: false });
  }
  return segments;
}

export type EpisodePlaybackStatusKind = 'playing' | 'watched' | 'in-progress' | 'unwatched';

export interface EpisodeBadgeMeta {
  /** Compact episode indicator shown on thumbnail corner (e.g. `E01`, `SP01`, `S01E02`). */
  codeBadge: string;
  /** Optional secondary badge for specials or multi-part episodes (e.g. `OVA`, `Part 2`). */
  kindBadge: string | null;
  /** Canonical playback state for visual indicator styling and screen-reader labels. */
  statusKind: EpisodePlaybackStatusKind;
  /** Short human-readable status text (`Playing`, `Watched`, resume time, or `null`). */
  statusLabel: string | null;
  /** Playback completion percentage (0..100). */
  progressPct: number;
  /** True when the episode is classified as a Special / OVA / Extra. */
  isSpecial: boolean;
}

/**
 * Both List view and Grid view render visual poster thumbnails, so sequential lazy
 * poster sampling stays enabled in both view modes and shares the LRU frame cache.
 */
export function shouldSampleEpisodePosters(viewMode: EpisodesViewMode): boolean {
  return viewMode === 'list' || viewMode === 'grid';
}

function detectSpecialKindTag(fileName: string): string | null {
  const withoutExt = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  const m = withoutExt.match(/(?:^|[\s._\-\[\(])(OVA|OAD|ONA|NCOP|NCED|PV|Recap)(?:$|[\s._\-\]\)0-9])/i);
  return m?.[1] ? m[1].toUpperCase() : null;
}

/**
 * Computes canonical episode badge indicators and playback status metadata shared
 * by both `EpisodesMenu` List view rows and Grid view poster cards.
 */
export function formatEpisodeBadgeMeta(
  entry: SeasonEpisodeEntry,
  indexInGroup: number,
  inSeasonGroup: boolean,
  resumeRec: ResumeRecord | undefined,
  isCurrent: boolean
): EpisodeBadgeMeta {
  const { item: ep } = entry;
  const { code, seasonShort } = formatEpisodeCardDisplay(entry, indexInGroup, inSeasonGroup);

  const codeBadge =
    !inSeasonGroup && seasonShort && !ep.isSpecial ? `${seasonShort}${code}` : code;

  const specialTag = ep.isSpecial ? detectSpecialKindTag(ep.fileName) ?? 'SP' : null;
  const kindBadge =
    ep.partLabel ??
    (specialTag && !codeBadge.toUpperCase().startsWith(specialTag) ? specialTag : null);

  const hasMeaningfulProgress = Boolean(
    resumeRec && !resumeRec.completed && resumeRec.positionSec >= 1 && resumeRec.durationSec > 0
  );

  const progressPct = resumeRec?.completed
    ? 100
    : hasMeaningfulProgress && resumeRec
      ? Math.min(100, Math.round((resumeRec.positionSec / resumeRec.durationSec) * 100))
      : 0;

  let statusKind: EpisodePlaybackStatusKind = 'unwatched';
  let statusLabel: string | null = null;

  if (isCurrent) {
    statusKind = 'playing';
    statusLabel = 'Playing';
  } else if (resumeRec?.completed) {
    statusKind = 'watched';
    statusLabel = 'Watched';
  } else if (hasMeaningfulProgress && resumeRec && progressPct > 0) {
    statusKind = 'in-progress';
    statusLabel = formatTime(resumeRec.positionSec);
  }

  return {
    codeBadge,
    kindBadge,
    statusKind,
    statusLabel,
    progressPct,
    isSpecial: Boolean(ep.isSpecial),
  };
}

/**
 * Enforces bounded LRU eviction on an insertion-ordered Map of cached episode posters.
 */
export function evictPosterCacheLru<K, V>(cache: Map<K, V>, limit = DEFAULT_POSTER_CACHE_LIMIT): void {
  if (limit <= 0) {
    cache.clear();
    return;
  }
  while (cache.size > limit) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

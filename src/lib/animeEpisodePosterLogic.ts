import {
  formatSeasonGroupLabel,
  type SeasonEpisodeGroup,
} from './folderLogic';
import { parseMediaFilename } from './filenameParser';
import type { EpisodeQueueItem, FileTrackingRecord } from '../types/player';

export type EpisodePosterMetadataSource =
  | 'anilist'
  | 'anizip'
  | 'mal-jikan'
  | 'anilist-series';

export interface RemoteEpisodePosterEntry {
  episodeNumber: number;
  url: string;
  kind: 'episode';
  title?: string | null;
  source: Exclude<EpisodePosterMetadataSource, 'anilist-series'>;
  site?: string | null;
}

export interface SeriesEpisodeMetadataResult {
  queryKey: string;
  anilistId?: number;
  malId?: number;
  seriesTitle?: string | null;
  bannerImage?: string | null;
  coverImage?: string | null;
  episodesByNumber: Record<number, RemoteEpisodePosterEntry>;
  fetchedAt: number;
}

export interface ResolvedEpisodeMetadataPoster {
  url: string;
  kind: 'episode' | 'series';
  title: string | null;
  source: EpisodePosterMetadataSource;
  site: string | null;
}

export interface GroupMetadataQuerySpec {
  groupKey: string;
  cacheKey: string;
  anilistId?: number;
  malId?: number;
  searchTitle?: string;
  seasonNumber: number | null;
  isSpecials: boolean;
}

export interface AniListMediaCandidatePayload {
  id: number;
  idMal?: number | null;
  format?: string | null;
  episodes?: number | null;
  seasonYear?: number | null;
  title?: {
    romaji?: string | null;
    english?: string | null;
    native?: string | null;
  } | null;
  bannerImage?: string | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
    medium?: string | null;
  } | null;
  streamingEpisodes?: Array<{
    title?: string | null;
    thumbnail?: string | null;
    url?: string | null;
    site?: string | null;
  } | null> | null;
}

export interface AniZipPayload {
  mappings?: {
    anilist_id?: number | null;
    mal_id?: number | null;
  } | null;
  episodes?: Record<
    string,
    {
      seasonNumber?: number | null;
      episodeNumber?: number | null;
      episode?: string | null;
      image?: string | null;
      title?: Record<string, string | undefined> | null;
    } | null
  > | null;
}

export interface JikanEpisodeVideosPayload {
  data?: Array<{
    mal_id?: number | null;
    title?: string | null;
    episode?: string | null;
    images?: {
      jpg?: {
        image_url?: string | null;
      } | null;
    } | null;
  } | null> | null;
}

const GENERIC_NON_SHOW_TITLES = new Set([
  'untitled',
  'video',
  'videos',
  'movie',
  'movies',
  'clip',
  'clips',
  'recording',
  'recordings',
  'screen',
  'screenshot',
  'screencast',
  'img',
  'vid',
  'sample',
  'test',
  'temp',
  'unknown',
  'downloads',
  'episodes',
  'specials',
  'extras',
  'ova',
  'ovas',
  'other videos',
  'imported episodes',
  'queued videos',
  'temporary playlist',
]);

const GENERIC_FOLDER_SEGMENTS_RE =
  /^(?:season\s*\d+|series\s*\d+|s0*\d+|specials?|extras?|ovas?|oads?|movies?|films?|subs?|subtitles?|downloads?|videos?|temp|anime)$/i;

/**
 * Validates remote episode thumbnail URLs strictly for browser `<img>` rendering.
 * Upgrades `http://` to `https://` to avoid mixed-content failures and rejects unsafe schemes.
 */
export function sanitizeRemotePosterUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (/^\/\//.test(normalized)) {
    normalized = `https:${normalized}`;
  } else if (/^http:\/\//i.test(normalized)) {
    normalized = `https://${normalized.slice(7)}`;
  }

  if (!/^https:\/\//i.test(normalized)) {
    return null;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.hostname.length < 3) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function cleanParsedEpisodeSubtitle(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^[\s\-–—:·.]+/, '')
    .replace(/[\s]+/g, ' ')
    .trim();
  return cleaned || null;
}

/**
 * Extracts integer episode number and clean subtitle from AniList `streamingEpisodes[].title`
 * (e.g. `"Episode 1 - The Journey's End"`, `"Ep. 12: Title"`, `"S2 E03 - North"`, `"04. Title"`).
 * Guards against fractional recaps like `"Episode 14.5 - Recap"` and `"OVA 1"` clobbering Ep 14 / Ep 1.
 */
export function parseAniListStreamingEpisodeTitle(rawTitle: unknown): {
  episodeNumber: number | null;
  title: string | null;
  isFractional: boolean;
} {
  if (typeof rawTitle !== 'string') {
    return { episodeNumber: null, title: null, isFractional: false };
  }
  const text = rawTitle.replace(/\s+/g, ' ').trim();
  if (!text) return { episodeNumber: null, title: null, isFractional: false };

  // Ignore OVA / Special / Recap entries in streamingEpisodes so they never overwrite Ep 1..N
  if (/^(?:OVA|OAD|ONA|SP|Special|Recap|Preview)\b/i.test(text)) {
    const afterSep = text.match(/[-–—:]\s*(.+)$/);
    return {
      episodeNumber: null,
      title: cleanParsedEpisodeSubtitle(afterSep?.[1]),
      isFractional: false,
    };
  }

  // Detect fractional recaps like "Episode 14.5 - Recap"
  const fractionalMatch = text.match(
    /^(?:Season\s*\d+\s*)?(?:Episode|Ep\.?|E)\s*0*(\d+)\.(\d+)\b(.*)$/i
  );
  if (fractionalMatch) {
    return {
      episodeNumber: null,
      title: cleanParsedEpisodeSubtitle(fractionalMatch[3]),
      isFractional: true,
    };
  }

  // Pattern 1: `(Season N / SN) Episode N` or `Ep. N` or `S2E03`
  const explicitEpMatch = text.match(
    /^(?:(?:Season\s*\d+|S\d{1,2})\s*[-–—:.\s]*)?(?:Episode|Ep\.?|E)\s*#?\s*0*(\d{1,4})\b(.*)$/i
  );
  if (explicitEpMatch) {
    const epNum = Number(explicitEpMatch[1]);
    if (Number.isInteger(epNum) && epNum >= 1 && epNum < 5000) {
      return {
        episodeNumber: epNum,
        title: cleanParsedEpisodeSubtitle(explicitEpMatch[2]),
        isFractional: false,
      };
    }
  }

  // Pattern 2: Leading number with punctuation separator: `"01 - Title"`, `"12. Title"`, `"3: Title"`
  const leadingNumMatch = text.match(/^0*(\d{1,4})(?:\s*[-–—:.]\s*(.+)|\s*$)/);
  if (leadingNumMatch) {
    const epNum = Number(leadingNumMatch[1]);
    if (Number.isInteger(epNum) && epNum >= 1 && epNum < 5000) {
      return {
        episodeNumber: epNum,
        title: cleanParsedEpisodeSubtitle(leadingNumMatch[2]),
        isFractional: false,
      };
    }
  }

  // Pattern 3: Embedded trailing/middle `"Episode 12 - Title"`
  const embeddedMatch = text.match(/\b(?:Episode|Ep\.?)\s*#?\s*0*(\d{1,4})\b(.*)$/i);
  if (embeddedMatch) {
    const epNum = Number(embeddedMatch[1]);
    if (Number.isInteger(epNum) && epNum >= 1 && epNum < 5000) {
      return {
        episodeNumber: epNum,
        title: cleanParsedEpisodeSubtitle(embeddedMatch[2]),
        isFractional: false,
      };
    }
  }

  return { episodeNumber: null, title: text, isFractional: false };
}

/**
 * Selects the strongest matching AniList search result for a given series query & season number,
 * preferring TV/ONA series entries and season alignment when seasonNumber > 1.
 */
export function pickBestAniListSearchCandidate(
  candidates: AniListMediaCandidatePayload[],
  seasonNumber: number | null,
  searchTitle?: string
): AniListMediaCandidatePayload | null {
  if (!candidates || candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const normalizedQuery = (searchTitle ?? '').toLowerCase().trim();
  const wantsSeasonNum = seasonNumber !== null && seasonNumber > 1 ? seasonNumber : null;

  const scoreCandidate = (cand: AniListMediaCandidatePayload, idx: number): number => {
    let score = Math.max(0, 12 - idx * 2);
    const fmt = (cand.format ?? '').toUpperCase();
    if (fmt === 'TV' || fmt === 'TV_SHORT') score += 8;
    else if (fmt === 'ONA' || fmt === 'OVA') score += 4;
    else if (fmt === 'MUSIC') score -= 12;

    if ((cand.streamingEpisodes?.length ?? 0) > 0) score += 5;

    const titles = [cand.title?.english, cand.title?.romaji, cand.title?.native]
      .filter((t): t is string => Boolean(t && t.trim()))
      .map((t) => t.toLowerCase());

    if (normalizedQuery) {
      if (titles.some((t) => t === normalizedQuery)) score += 10;
      else if (titles.some((t) => t.includes(normalizedQuery))) score += 4;
    }

    if (wantsSeasonNum !== null) {
      const seasonWords = [
        `season ${wantsSeasonNum}`,
        `s${wantsSeasonNum}`,
        `${wantsSeasonNum}nd season`,
        `${wantsSeasonNum}rd season`,
        `${wantsSeasonNum}th season`,
        `part ${wantsSeasonNum}`,
        ` ${wantsSeasonNum}`,
      ];
      if (titles.some((t) => seasonWords.some((sw) => t.includes(sw)))) {
        score += 12;
      }
    }

    return score;
  };

  let best = candidates[0];
  let bestScore = scoreCandidate(best, 0);
  for (let i = 1; i < candidates.length; i++) {
    const sc = scoreCandidate(candidates[i], i);
    if (sc > bestScore) {
      bestScore = sc;
      best = candidates[i];
    }
  }
  return best;
}

/**
 * Parses an AniList `Media` GraphQL payload into a normalized `SeriesEpisodeMetadataResult`.
 */
export function parseAniListMediaEpisodeMetadata(
  media: AniListMediaCandidatePayload | null | undefined,
  queryKey: string,
  now = Date.now()
): SeriesEpisodeMetadataResult | null {
  if (!media || typeof media.id !== 'number') return null;

  const episodesByNumber: Record<number, RemoteEpisodePosterEntry> = {};
  for (const rawEp of media.streamingEpisodes ?? []) {
    if (!rawEp) continue;
    const url = sanitizeRemotePosterUrl(rawEp.thumbnail);
    if (!url) continue;
    const parsed = parseAniListStreamingEpisodeTitle(rawEp.title);
    if (parsed.isFractional || parsed.episodeNumber === null) continue;
    if (!episodesByNumber[parsed.episodeNumber]) {
      episodesByNumber[parsed.episodeNumber] = {
        episodeNumber: parsed.episodeNumber,
        url,
        kind: 'episode',
        title: parsed.title,
        source: 'anilist',
        site: rawEp.site ?? null,
      };
    }
  }

  const seriesTitle =
    media.title?.english?.trim() ||
    media.title?.romaji?.trim() ||
    media.title?.native?.trim() ||
    null;

  return {
    queryKey,
    anilistId: media.id,
    malId: typeof media.idMal === 'number' ? media.idMal : undefined,
    seriesTitle,
    bannerImage: sanitizeRemotePosterUrl(media.bannerImage),
    coverImage:
      sanitizeRemotePosterUrl(media.coverImage?.extraLarge) ??
      sanitizeRemotePosterUrl(media.coverImage?.large) ??
      sanitizeRemotePosterUrl(media.coverImage?.medium),
    episodesByNumber,
    fetchedAt: now,
  };
}

/**
 * Parses an AniZip (`api.ani.zip/mappings`) payload into `SeriesEpisodeMetadataResult`
 * with per-episode TVDB preview screencaps and localized English titles.
 */
export function parseAniZipEpisodeMetadata(
  payload: AniZipPayload | null | undefined,
  queryKey: string,
  now = Date.now()
): SeriesEpisodeMetadataResult | null {
  if (!payload || !payload.episodes) return null;

  const episodesByNumber: Record<number, RemoteEpisodePosterEntry> = {};

  for (const [key, ep] of Object.entries(payload.episodes)) {
    if (!ep) continue;
    // Skip specials/OVAs keyed like "S1", "OP1", or seasonNumber === 0
    if (/^[a-z]/i.test(key) || ep.seasonNumber === 0) continue;

    const rawNum =
      typeof ep.episodeNumber === 'number' && Number.isInteger(ep.episodeNumber)
        ? ep.episodeNumber
        : /^\d+$/.test(key)
          ? Number(key)
          : null;
    if (rawNum === null || rawNum < 1) continue;

    const url = sanitizeRemotePosterUrl(ep.image);
    if (!url) continue;

    const title =
      ep.title?.en?.trim() ||
      ep.title?.['x-jat']?.trim() ||
      ep.title?.ja?.trim() ||
      null;

    episodesByNumber[rawNum] = {
      episodeNumber: rawNum,
      url,
      kind: 'episode',
      title,
      source: 'anizip',
      site: null,
    };
  }

  return {
    queryKey,
    anilistId:
      typeof payload.mappings?.anilist_id === 'number'
        ? payload.mappings.anilist_id
        : undefined,
    malId:
      typeof payload.mappings?.mal_id === 'number' ? payload.mappings.mal_id : undefined,
    seriesTitle: null,
    bannerImage: null,
    coverImage: null,
    episodesByNumber,
    fetchedAt: now,
  };
}

/**
 * Parses Jikan v4 (`/v4/anime/{malId}/videos/episodes`) response as a silent fallback source.
 */
export function parseJikanEpisodeVideosMetadata(
  payload: JikanEpisodeVideosPayload | null | undefined,
  queryKey: string,
  malId?: number,
  now = Date.now()
): SeriesEpisodeMetadataResult | null {
  if (!payload || !Array.isArray(payload.data)) return null;

  const episodesByNumber: Record<number, RemoteEpisodePosterEntry> = {};
  for (const row of payload.data) {
    if (!row) continue;
    const url = sanitizeRemotePosterUrl(row.images?.jpg?.image_url);
    if (!url) continue;
    const parsedFromTitle = parseAniListStreamingEpisodeTitle(row.episode ?? row.title);
    const epNum =
      typeof row.mal_id === 'number' && Number.isInteger(row.mal_id) && row.mal_id >= 1
        ? row.mal_id
        : parsedFromTitle.episodeNumber;
    if (epNum === null || epNum < 1) continue;

    episodesByNumber[epNum] = {
      episodeNumber: epNum,
      url,
      kind: 'episode',
      title: row.title?.trim() || parsedFromTitle.title || null,
      source: 'mal-jikan',
      site: 'MyAnimeList',
    };
  }

  return {
    queryKey,
    malId,
    seriesTitle: null,
    bannerImage: null,
    coverImage: null,
    episodesByNumber,
    fetchedAt: now,
  };
}

/**
 * Merges a primary `SeriesEpisodeMetadataResult` (e.g. AniList) with a secondary enrichment
 * source (e.g. AniZip or Jikan), preserving crisp per-episode images while backfilling
 * missing episodes and missing official episode titles.
 */
export function mergeSeriesEpisodeMetadata(
  primary: SeriesEpisodeMetadataResult | null,
  secondary: SeriesEpisodeMetadataResult | null
): SeriesEpisodeMetadataResult | null {
  if (!primary) return secondary;
  if (!secondary) return primary;

  const mergedEpisodes: Record<number, RemoteEpisodePosterEntry> = {
    ...primary.episodesByNumber,
  };

  for (const [key, secEp] of Object.entries(secondary.episodesByNumber)) {
    const epNum = Number(key);
    const cur = mergedEpisodes[epNum];
    if (!cur) {
      mergedEpisodes[epNum] = secEp;
    } else if (!cur.title && secEp.title) {
      mergedEpisodes[epNum] = { ...cur, title: secEp.title };
    }
  }

  return {
    queryKey: primary.queryKey || secondary.queryKey,
    anilistId: primary.anilistId ?? secondary.anilistId,
    malId: primary.malId ?? secondary.malId,
    seriesTitle: primary.seriesTitle ?? secondary.seriesTitle ?? null,
    bannerImage: primary.bannerImage ?? secondary.bannerImage ?? null,
    coverImage: primary.coverImage ?? secondary.coverImage ?? null,
    episodesByNumber: mergedEpisodes,
    fetchedAt: Math.max(primary.fetchedAt, secondary.fetchedAt),
  };
}

function normalizeCandidateShowTitle(raw: string): string | null {
  const cleaned = raw
    .replace(/\s*·\s*Temporary Playlist$/i, '')
    .replace(/\s*\(\d+\s*files?\)$/i, '')
    .replace(/\b(?:Season\s*\d+|S\d{1,2}|\d+(?:st|nd|rd|th)\s+Season)\b/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 2) return null;
  if (/^\d{1,4}$/.test(cleaned)) return null;
  if (GENERIC_NON_SHOW_TITLES.has(cleaned.toLowerCase())) return null;
  return cleaned;
}

/**
 * Extracts a clean anime series title from a `SeasonEpisodeGroup` and `folderLabel`.
 * Checks parsed video filenames first, then root/ancestor path folders (e.g. `Frieren/Season 01/01.mkv`),
 * and rejects generic local placeholders like `"untitled"`, `"test"`, or `"clip"`.
 */
export function extractShowTitleFromEpisodeGroup(
  group: Pick<SeasonEpisodeGroup, 'items'>,
  folderLabel?: string
): string | null {
  const titleCounts = new Map<string, { display: string; count: number }>();

  const bump = (candidateRaw: string | null | undefined, weight = 1) => {
    if (!candidateRaw) return;
    const normalized = normalizeCandidateShowTitle(candidateRaw);
    if (!normalized) return;
    const key = normalized.toLowerCase();
    const prev = titleCounts.get(key);
    if (prev) {
      prev.count += weight;
    } else {
      titleCounts.set(key, { display: normalized, count: weight });
    }
  };

  for (const { item } of group.items) {
    const parsed = parseMediaFilename(item.fileName);
    if (parsed.cleanedTitle) {
      bump(parsed.cleanedTitle, 2);
    }

    const pathParts = item.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    if (pathParts.length >= 2) {
      // Check outermost non-generic ancestor folders first (e.g. "Frieren" in "Frieren/Season 01/01.mkv")
      for (let i = 0; i < pathParts.length - 1; i++) {
        const seg = pathParts[i].trim();
        if (!GENERIC_FOLDER_SEGMENTS_RE.test(seg)) {
          bump(seg, 1);
          break;
        }
      }
    }
  }

  if (titleCounts.size > 0) {
    let best: { display: string; count: number } | null = null;
    for (const candidate of titleCounts.values()) {
      if (!best || candidate.count > best.count) {
        best = candidate;
      }
    }
    if (best) return best.display;
  }

  if (folderLabel) {
    return normalizeCandidateShowTitle(folderLabel);
  }

  return null;
}

/**
 * Computes the deterministic metadata lookup specification for a `SeasonEpisodeGroup`.
 * Uses confirmed per-file `trackingByFile` IDs inside that group first (without leaking Season 1 IDs
 * onto Season 2 groups), and otherwise builds a clean title + optional season search query.
 */
export function resolveGroupMetadataQuerySpec(
  group: Pick<SeasonEpisodeGroup, 'key' | 'seasonNumber' | 'isSpecials' | 'items'>,
  folderLabel?: string,
  trackingByFile?: Record<string, FileTrackingRecord>
): GroupMetadataQuerySpec | null {
  if (group.items.length === 0) return null;

  // 1. Check for a confirmed AniList/MAL tracking record inside THIS group first
  if (trackingByFile) {
    for (const { item } of group.items) {
      if (!item.fileId) continue;
      const rec = trackingByFile[item.fileId];
      if (!rec || !rec.match || typeof rec.match !== 'object') continue;
      const { anilistId, malId, title } = rec.match;
      if (anilistId || malId) {
        const cacheKey = anilistId ? `al:${anilistId}` : `mal:${malId}`;
        return {
          groupKey: group.key,
          cacheKey,
          ...(anilistId ? { anilistId } : {}),
          ...(malId ? { malId } : {}),
          searchTitle: title,
          seasonNumber: group.seasonNumber,
          isSpecials: group.isSpecials,
        };
      }
    }
  }

  // 2. Fall back to parsed show title (+ explicit season qualifier for Season 2+)
  const baseTitle = extractShowTitleFromEpisodeGroup(group, folderLabel);
  if (!baseTitle) return null;

  const seasonSuffix =
    !group.isSpecials && group.seasonNumber !== null && group.seasonNumber > 1
      ? ` Season ${group.seasonNumber}`
      : '';
  const searchTitle = `${baseTitle}${seasonSuffix}`.trim();
  const normalizedKey = `search:${searchTitle.toLowerCase()}${group.isSpecials ? ':sp' : ''}`;

  return {
    groupKey: group.key,
    cacheKey: normalizedKey,
    searchTitle,
    seasonNumber: group.seasonNumber,
    isSpecials: group.isSpecials,
  };
}

/**
 * Resolves the remote preview poster and optional official episode title for a single episode.
 * Never maps `OVA` / `Special` episode numbers onto regular series episodes `1..N`.
 */
export function resolveMetadataPosterForEpisode(
  ep: Pick<EpisodeQueueItem, 'episode' | 'isSpecial' | 'season'>,
  seriesMeta: SeriesEpisodeMetadataResult | null | undefined,
  failedUrls?: ReadonlySet<string>
): ResolvedEpisodeMetadataPoster | null {
  if (!seriesMeta) return null;

  if (!ep.isSpecial && ep.episode !== null && ep.episode >= 1) {
    const entry = seriesMeta.episodesByNumber[ep.episode];
    if (entry && (!failedUrls || !failedUrls.has(entry.url))) {
      return {
        url: entry.url,
        kind: 'episode',
        title: entry.title ?? null,
        source: entry.source,
        site: entry.site ?? null,
      };
    }
  }

  // Series-level artwork fallback (prefer landscape bannerImage for 16:9 poster slots)
  const seriesCandidates = [seriesMeta.bannerImage, seriesMeta.coverImage];
  for (const cand of seriesCandidates) {
    if (cand && (!failedUrls || !failedUrls.has(cand))) {
      return {
        url: cand,
        kind: 'series',
        title: null,
        source: 'anilist-series',
        site: null,
      };
    }
  }

  return null;
}

export function formatGroupFallbackHeading(group: SeasonEpisodeGroup): string {
  return formatSeasonGroupLabel(group.seasonNumber, group.isSpecials, group.label);
}

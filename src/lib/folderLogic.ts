import type { EpisodeQueueItem, StoredFolderFileMeta } from '../types/player';
import { parseMediaFilename } from './filenameParser';

const PLAYABLE_VIDEO_EXTENSIONS = new Set([
  'mkv',
  'mp4',
  'm4v',
  'webm',
  'mov',
  'avi',
  'ts',
  'm2ts',
  'ogm',
  'mts',
]);

const EXTERNAL_SUBTITLE_EXTENSIONS = new Set(['ass', 'ssa', 'srt', 'vtt']);

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function isPlayableVideoFilename(name: string): boolean {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? PLAYABLE_VIDEO_EXTENSIONS.has(m[1]) : false;
}

export function isExternalSubtitleFilename(name: string): boolean {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? EXTERNAL_SUBTITLE_EXTENSIONS.has(m[1]) : false;
}

export interface RawFolderFileEntry {
  file: File;
  relativePath: string;
  fileHandle?: FileSystemFileHandle;
}

export interface ParsedFolderSeasonInfo {
  season: number | null;
  partLabel: string | null;
  isSpecialFolder: boolean;
  specialCategoryLabel: string | null;
  sourceFolder: string | null;
}

const FOLDER_SPECIALS_RE =
  /(?:^|[\s._\-\[\(])(specials?|extras?|ovas?|oads?|onas?|bonuses?|ncop|nced|ost|recaps?|sp)(?:$|[\s._\-\]\)])/i;
const FOLDER_MOVIES_RE =
  /(?:^|[\s._\-\[\(])(movies?|films?|theatrical)(?:$|[\s._\-\]\)])/i;
const FOLDER_SEASON_WORD_RE =
  /(?:^|[\s._\-\[\(])(?:season|series|saison|temporada|staffel|stagione)[\s._\-]*0*(\d{1,2})(?:$|[\s._\-\]\)])/i;
const FOLDER_ORDINAL_SEASON_RE = /\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i;
const FOLDER_SHORT_S_RE = /(?:^|[\s._\-\[\(])S0*(\d{1,2})(?:$|[\s._\-\]\)])/i;
const FOLDER_PART_OR_COUR_RE = /\b(part|cour)[\s._\-]*0*(\d{1,2})\b/i;

/**
 * Extracts season number, specials/movies classification, and optional part/cour qualifier
 * from ancestor folder names inside a relative path (e.g. `Frieren/Season 02/01.mkv`,
 * `Attack on Titan/S04 Part 2/Ep 01.mkv`, `Show/Specials/OVA 01.mkv`).
 */
export function parseSeasonFromFolderPath(relativePath: string): ParsedFolderSeasonInfo {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized.split('/').filter(Boolean);
  // Need at least one parent directory before the filename
  if (parts.length < 2) {
    return {
      season: null,
      partLabel: null,
      isSpecialFolder: false,
      specialCategoryLabel: null,
      sourceFolder: null,
    };
  }

  const folderSegments = parts.slice(0, -1);
  const immediateFolder = folderSegments[folderSegments.length - 1] || null;

  let season: number | null = null;
  let partLabel: string | null = null;
  let isSpecialFolder = false;
  let specialCategoryLabel: string | null = null;

  // Walk from innermost folder outward so nested season folders take priority over root show name
  for (let i = folderSegments.length - 1; i >= 0; i--) {
    const seg = folderSegments[i];

    if (!partLabel) {
      const partMatch = seg.match(FOLDER_PART_OR_COUR_RE);
      if (partMatch) {
        const kind = partMatch[1].toLowerCase() === 'cour' ? 'Cour' : 'Part';
        partLabel = `${kind} ${Number(partMatch[2])}`;
      }
    }

    if (!isSpecialFolder) {
      if (FOLDER_MOVIES_RE.test(seg)) {
        isSpecialFolder = true;
        specialCategoryLabel = 'Movies';
      } else if (FOLDER_SPECIALS_RE.test(seg)) {
        isSpecialFolder = true;
        specialCategoryLabel = 'Specials';
      }
    }

    if (season === null) {
      const wordMatch = seg.match(FOLDER_SEASON_WORD_RE);
      if (wordMatch) {
        season = Number(wordMatch[1]);
        continue;
      }
      const ordMatch = seg.match(FOLDER_ORDINAL_SEASON_RE);
      if (ordMatch) {
        season = Number(ordMatch[1]);
        continue;
      }
      const shortMatch = seg.match(FOLDER_SHORT_S_RE);
      if (shortMatch) {
        season = Number(shortMatch[1]);
        continue;
      }
    }
  }

  if (season === 0) {
    isSpecialFolder = true;
    specialCategoryLabel = specialCategoryLabel ?? 'Specials';
  }

  return {
    season,
    partLabel,
    isSpecialFolder,
    specialCategoryLabel,
    sourceFolder: immediateFolder,
  };
}

function cleanEpisodeTitleTail(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/\[[0-9A-Fa-f]{8}\]/g, ' ')
    .replace(
      /[\[(][^\]\)]*(?:1080p|720p|2160p|480p|4K|HEVC|x265|x264|H\.?264|H\.?265|AV1|AAC|FLAC|Opus|DDP|DTS|WEB-?DL|WEBRip|BluRay|BDRip|Dual[-.\s]?Audio|10bit|Multi-?Subs?)[^\]\)]*[\])]/gi,
      ' '
    )
    .replace(
      /\b(?:2160p|1440p|1080p|720p|480p|WEB-?DL|WEBRip|BluRay|BDRip|x264|x265|HEVC|AAC|FLAC|Opus|DDP5\.1)\b.*$/i,
      ''
    )
    .replace(/[_]+/g, ' ')
    .replace(/^[\s._\-–—:]+|[\s._\-–—:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || null;
}

/**
 * Fallback regex parser for filenames common inside season subfolders that `parseMediaFilename`
 * intentionally treats as ambiguous at root level or omits trailing episode titles for:
 * - `S01E01 - Pilot.mkv`, `S01_E02_Journey.mp4`
 * - `1x04 - Title.mkv` / `2x11.mp4`
 * - `01.mkv`, `02 - Into the Woods.mkv`, `03_Title.mp4`, `04 Pilot.mp4`
 * - `E05.mkv`, `Episode 05.mkv`, `#05.mkv`
 */
export function parseFallbackSeasonEpisodeFromFilename(fileName: string): {
  season: number | null;
  episode: number | null;
  episodeTitle: string | null;
} {
  const baseName = fileName.replace(/^.*[\\/]/, '');
  const withoutExt = baseName.replace(/\.[^.]+$/, '').trim();

  // 0. SxxExx with optional trailing episode title (e.g. `S01E01 - Pilot`, `S02_E03_Journey`)
  const sxeMatch = withoutExt.match(
    /(?:^|[\s._\-\[\(])S0*(\d{1,2})[._\s-]*E0*(\d{1,3})(?:v\d+)?(?:[-–~]E?\d{1,3})?(?=$|[\s._\-\]\)\(])/i
  );
  if (sxeMatch) {
    const after = withoutExt.slice((sxeMatch.index ?? 0) + sxeMatch[0].length);
    return {
      season: Number(sxeMatch[1]),
      episode: Number(sxeMatch[2]),
      episodeTitle: cleanEpisodeTitleTail(after),
    };
  }

  // 1. NxNN format (e.g. `1x04`, `02x12 - Title`)
  const nxMatch = withoutExt.match(/(?:^|[\s._\-\[\(])0*(\d{1,2})x0*(\d{1,3})(?:$|[\s._\-\]\)])/i);
  if (nxMatch) {
    const after = withoutExt.slice((nxMatch.index ?? 0) + nxMatch[0].length);
    return {
      season: Number(nxMatch[1]),
      episode: Number(nxMatch[2]),
      episodeTitle: cleanEpisodeTitleTail(after),
    };
  }

  // 2. Leading `E01` / `Ep 01` / `Episode 01` / `#01`
  const leadEpMatch = withoutExt.match(
    /^(?:Ep(?:isode)?\.?|E|#)\s*0*(\d{1,4})(?:v\d+)?(?:\s*[-–—._:]\s*(.+)|\s+([A-Za-z].+))?$/i
  );
  if (leadEpMatch) {
    return {
      season: null,
      episode: Number(leadEpMatch[1]),
      episodeTitle: cleanEpisodeTitleTail(leadEpMatch[2] ?? leadEpMatch[3]),
    };
  }

  // 3. Bare leading episode number: `01`, `01 - Pilot`, `02. Opening Act`, `03 Pilot` (exclude 4-digit years like 2024)
  const bareLeadMatch = withoutExt.match(
    /^0*(\d{1,3})(?:v\d+)?(?:$|\s*[-–—._:]\s*(.+)|\s+([A-Za-z].+))$/
  );
  if (bareLeadMatch) {
    const num = Number(bareLeadMatch[1]);
    if (num >= 0 && num < 1000) {
      return {
        season: null,
        episode: num,
        episodeTitle: cleanEpisodeTitleTail(bareLeadMatch[2] ?? bareLeadMatch[3]),
      };
    }
  }

  return { season: null, episode: null, episodeTitle: null };
}

/**
 * Formats a clean human-readable season heading from parsed season metadata.
 */
export function formatSeasonGroupLabel(
  season: number | null,
  isSpecial: boolean,
  specialCategoryLabel?: string | null
): string {
  if (isSpecial || season === 0) {
    return specialCategoryLabel || 'Specials';
  }
  if (season !== null && season > 0) {
    return `Season ${season}`;
  }
  return 'Episodes';
}

/**
 * Builds a naturally sorted episode queue from imported local video files,
 * combining regex season/episode detection across both ancestor folder names and filenames.
 * - Confidently parsed season & episode numbers sort numerically (Season 1 Ep 1..N -> Season 2 Ep 1..N -> Specials).
 * - Uncertain filenames fall back cleanly to natural readable relative-path sorting.
 */
export function buildSortedEpisodeQueue(entries: RawFolderFileEntry[]): EpisodeQueueItem[] {
  const playable = entries.filter((e) => isPlayableVideoFilename(e.file.name));

  const items: EpisodeQueueItem[] = playable.map((entry) => {
    const relPath = entry.relativePath || entry.file.name;
    const parsed = parseMediaFilename(entry.file.name);
    const folderInfo = parseSeasonFromFolderPath(relPath);
    const fallbackEp =
      parsed.episode === null || parsed.season === null || !parsed.cleanedTitle
        ? parseFallbackSeasonEpisodeFromFilename(entry.file.name)
        : { season: null, episode: null, episodeTitle: null };

    // Protect numbered episodes inside explicit numbered season folders (e.g. `Season 01/01 - Ed and Al.mkv`
    // or `Season 01/02 - Special Delivery.mkv`) from weak title-word special matches (`Ed`, `Special`, `Preview`).
    const isExplicitSpecialFilename =
      /^(?:\[[^\]]+\]\s*)?(?:OVA|OAD|ONA|NCOP|NCED|PV|CM|SP\s*\d)/i.test(entry.file.name);
    const suppressTitleSpecialFalsePositive =
      parsed.isSpecial &&
      !isExplicitSpecialFilename &&
      !folderInfo.isSpecialFolder &&
      folderInfo.season !== null &&
      folderInfo.season > 0 &&
      fallbackEp.episode !== null &&
      fallbackEp.episode > 0;

    // Resolve season: explicit filename season (S02E01 / 2x01 / Title S2) > folder season
    let resolvedSeason: number | null =
      parsed.season ?? fallbackEp.season ?? folderInfo.season ?? null;

    // Resolve episode: primary filename parser (unless suppressed false-positive special) > fallback parser
    const resolvedEpisode: number | null = suppressTitleSpecialFalsePositive
      ? fallbackEp.episode
      : parsed.episode ?? fallbackEp.episode ?? null;

    // Determine specials classification
    const isSpecial =
      (!suppressTitleSpecialFalsePositive && parsed.isSpecial) ||
      resolvedSeason === 0 ||
      (folderInfo.isSpecialFolder && (resolvedSeason === null || resolvedSeason === 0));

    if (isSpecial && resolvedSeason === null) {
      resolvedSeason = 0;
    }

    const hasConfidentEpisode =
      resolvedEpisode !== null && !isSpecial && resolvedEpisode >= 0;

    let episodeBadge: string | null = null;
    if (hasConfidentEpisode) {
      const epStr =
        !suppressTitleSpecialFalsePositive && parsed.episodeEnd !== null
          ? `Ep ${resolvedEpisode}–${parsed.episodeEnd}`
          : `Ep ${resolvedEpisode}`;
      episodeBadge =
        resolvedSeason !== null && resolvedSeason > 0
          ? `S${String(resolvedSeason).padStart(2, '0')} · ${epStr}`
          : epStr;
    } else if (isSpecial) {
      episodeBadge =
        parsed.specialLabel ||
        (resolvedEpisode !== null
          ? `${folderInfo.specialCategoryLabel === 'Movies' ? 'Movie' : 'SP'} ${resolvedEpisode}`
          : folderInfo.specialCategoryLabel || 'Special');
    } else if (resolvedSeason !== null && resolvedSeason > 0) {
      episodeBadge = `S${String(resolvedSeason).padStart(2, '0')}`;
    }

    const seasonLabel =
      isSpecial || (resolvedSeason !== null && resolvedSeason > 0)
        ? formatSeasonGroupLabel(resolvedSeason, isSpecial, folderInfo.specialCategoryLabel)
        : null;

    // Build clean human-readable display label
    let displayLabel: string;
    if (
      hasConfidentEpisode &&
      !suppressTitleSpecialFalsePositive &&
      parsed.episode !== null &&
      parsed.cleanedTitle &&
      !/^\d{1,3}$/.test(parsed.cleanedTitle)
    ) {
      displayLabel = `${parsed.cleanedTitle} — ${episodeBadge}`;
    } else if (hasConfidentEpisode && fallbackEp.episodeTitle) {
      displayLabel = fallbackEp.episodeTitle;
    } else if (hasConfidentEpisode && episodeBadge) {
      displayLabel = episodeBadge;
    } else {
      displayLabel = entry.file.name.replace(/\.[^.]+$/, '');
    }

    return {
      id: relPath || `${entry.file.name}::${entry.file.size}`,
      file: entry.file,
      ...(entry.fileHandle ? { fileHandle: entry.fileHandle } : {}),
      fileName: entry.file.name,
      relativePath: relPath,
      fileSize: entry.file.size,
      displayLabel,
      episodeBadge,
      season: resolvedSeason,
      episode: resolvedEpisode,
      seasonLabel,
      partLabel: folderInfo.partLabel,
      isSpecial,
      sourceFolder: folderInfo.sourceFolder,
      confidentOrder: hasConfidentEpisode,
    };
  });

  const seasonRank = (item: EpisodeQueueItem): number => {
    if (item.isSpecial || item.season === 0) return 9000;
    if (item.season !== null && item.season > 0) return item.season;
    return 8000; // Unnumbered main videos come after explicit numbered seasons, before specials
  };

  items.sort((a, b) => {
    const rankA = seasonRank(a);
    const rankB = seasonRank(b);
    if (rankA !== rankB) return rankA - rankB;

    // Within same season, sort by part/cour label naturally if both differ
    if (a.partLabel && b.partLabel && a.partLabel !== b.partLabel) {
      const partCmp = naturalCollator.compare(a.partLabel, b.partLabel);
      if (partCmp !== 0) return partCmp;
    }

    if (a.episode !== null && b.episode !== null && a.episode !== b.episode) {
      return a.episode - b.episode;
    }

    if (a.confidentOrder !== b.confidentOrder) {
      return a.confidentOrder ? -1 : 1;
    }

    return naturalCollator.compare(a.relativePath, b.relativePath);
  });

  return items;
}

export interface SeasonEpisodeEntry {
  item: EpisodeQueueItem;
  queueIndex: number;
}

export interface SeasonEpisodeGroup {
  key: string;
  label: string;
  shortLabel: string;
  seasonNumber: number | null;
  isSpecials: boolean;
  items: SeasonEpisodeEntry[];
}

export interface GroupedEpisodeQueue {
  hasSeasonGroups: boolean;
  seasonCount: number;
  groups: SeasonEpisodeGroup[];
}

/**
 * Automatically groups a sorted episode queue into structured Season sections for `EpisodesMenu`.
 * - Numbered seasons (`Season 1`, `Season 2`, ...) appear in ascending numeric order.
 * - Specials / Movies (`Specials`, `Movies`) appear cleanly after numbered seasons.
 * - Subfolder-based fallback groups are created when multiple distinct subfolders exist without
 *   explicit season numbers (e.g. `Arc 1/`, `Arc 2/`).
 * - Flat single-folder playlists without season tags stay ungrouped (`hasSeasonGroups: false`)
 *   to avoid adding unnecessary accordion chrome.
 */
export function groupEpisodesBySeason(episodes: EpisodeQueueItem[]): GroupedEpisodeQueue {
  if (episodes.length === 0) {
    return { hasSeasonGroups: false, seasonCount: 0, groups: [] };
  }

  const hasExplicitSeasonOrSpecial = episodes.some(
    (ep) => (ep.season !== null && ep.season > 0) || Boolean(ep.isSpecial)
  );

  // Check if there are multiple distinct nested subfolders even without explicit season regex matches
  const nestedSubfolders = new Set<string>();
  for (const ep of episodes) {
    const parts = ep.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    // Depth >= 3 means RootFolder/Subfolder/file.mkv
    if (parts.length >= 3) {
      nestedSubfolders.add(parts[parts.length - 2]);
    }
  }

  if (!hasExplicitSeasonOrSpecial && nestedSubfolders.size < 2) {
    return {
      hasSeasonGroups: false,
      seasonCount: 0,
      groups: [
        {
          key: 'ungrouped',
          label: 'Episodes',
          shortLabel: 'All',
          seasonNumber: null,
          isSpecials: false,
          items: episodes.map((item, queueIndex) => ({ item, queueIndex })),
        },
      ],
    };
  }

  const groupMap = new Map<string, SeasonEpisodeGroup>();

  episodes.forEach((item, queueIndex) => {
    let key: string;
    let label: string;
    let shortLabel: string;
    let seasonNumber: number | null = null;
    let isSpecials = false;

    if (item.isSpecial || item.season === 0) {
      isSpecials = true;
      seasonNumber = 0;
      label = item.seasonLabel || 'Specials';
      key = `specials:${label.toLowerCase()}`;
      shortLabel = label === 'Movies' ? 'Movies' : 'Specials';
    } else if (item.season !== null && item.season > 0) {
      seasonNumber = item.season;
      label = `Season ${item.season}`;
      key = `season:${item.season}`;
      shortLabel = `S${String(item.season).padStart(2, '0')}`;
    } else if (nestedSubfolders.size >= 2) {
      const parts = item.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
      const folder = parts.length >= 3 ? parts[parts.length - 2] : 'Other Videos';
      key = `folder:${folder.toLowerCase()}`;
      label = folder;
      shortLabel = folder.length > 10 ? `${folder.slice(0, 9)}…` : folder;
    } else {
      key = 'other';
      label = 'Other Videos';
      shortLabel = 'Other';
    }

    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        label,
        shortLabel,
        seasonNumber,
        isSpecials,
        items: [],
      };
      groupMap.set(key, group);
    }
    group.items.push({ item, queueIndex });
  });

  const groups = Array.from(groupMap.values());
  groups.sort((a, b) => {
    const rank = (g: SeasonEpisodeGroup) => {
      if (g.seasonNumber !== null && g.seasonNumber > 0) return g.seasonNumber;
      if (g.key.startsWith('folder:')) return 5000;
      if (g.key === 'other') return 8000;
      if (g.isSpecials) return 9000;
      return 9500;
    };
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    return naturalCollator.compare(a.label, b.label);
  });

  const numberedSeasonCount = groups.filter(
    (g) => g.seasonNumber !== null && g.seasonNumber > 0
  ).length;

  return {
    hasSeasonGroups: true,
    seasonCount: numberedSeasonCount > 0 ? numberedSeasonCount : groups.length,
    groups,
  };
}

/**
 * Formats an accurate human-readable queue summary distinguishing numbered seasons
 * from Specials/Movies groups (e.g. `5 videos · 2 seasons · 1 special`).
 */
export function formatSeasonQueueSummary(
  grouped: GroupedEpisodeQueue,
  totalCount: number
): string {
  const videoPart = `${totalCount} ${totalCount === 1 ? 'video' : 'videos'}`;
  if (!grouped.hasSeasonGroups) {
    return `${videoPart} · natural order`;
  }

  const numberedSeasons = grouped.groups.filter(
    (g) => g.seasonNumber !== null && g.seasonNumber > 0
  ).length;
  const specialVideos = grouped.groups
    .filter((g) => g.isSpecials)
    .reduce((sum, g) => sum + g.items.length, 0);
  const folderGroups = grouped.groups.filter((g) => g.key.startsWith('folder:')).length;

  const parts: string[] = [videoPart];
  if (numberedSeasons > 0) {
    parts.push(`${numberedSeasons} ${numberedSeasons === 1 ? 'season' : 'seasons'}`);
  } else if (folderGroups > 0) {
    parts.push(`${folderGroups} ${folderGroups === 1 ? 'folder' : 'folders'}`);
  }
  if (specialVideos > 0) {
    parts.push(`${specialVideos} ${specialVideos === 1 ? 'special' : 'specials'}`);
  }
  return parts.join(' · ');
}

/**
 * Conservatively matches a newly reimported file against previously stored folder entries
 * so resume data and last-played selection are recovered WITHOUT falsely attaching progress
 * to an unrelated file that merely happens to share the same filename.
 *
 * Requires exact file size match AND (exact relative path OR exact fileName) — or exact content fileId.
 */
export function matchReimportedFileConservatively(
  candidate: { fileName: string; relativePath: string; fileSize: number; fileId?: string },
  previousFiles: StoredFolderFileMeta[]
): StoredFolderFileMeta | null {
  // 1. Exact content fingerprint match
  if (candidate.fileId) {
    const byId = previousFiles.find((p) => p.fileId && p.fileId === candidate.fileId);
    if (byId) return byId;
  }

  // 2. Exact relative path + exact byte size
  const byPathAndSize = previousFiles.find(
    (p) => p.relativePath === candidate.relativePath && p.fileSize === candidate.fileSize
  );
  if (byPathAndSize) return byPathAndSize;

  // 3. Exact filename + exact byte size (handles iPad Files multi-file reimport where folder prefix differs)
  const byNameAndSize = previousFiles.find(
    (p) => p.fileName === candidate.fileName && p.fileSize === candidate.fileSize
  );
  if (byNameAndSize) return byNameAndSize;

  return null;
}

/**
 * Infers a clean folder label from webkitRelativePath or falls back to a multi-file group label.
 */
export function inferFolderLabel(
  entries: RawFolderFileEntry[],
  explicitFolderName?: string
): string {
  if (explicitFolderName && explicitFolderName.trim()) {
    return explicitFolderName.trim();
  }
  const topRoots = new Set<string>();
  for (const e of entries) {
    const parts = e.relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    if (parts.length >= 2) {
      topRoots.add(parts[0]);
    }
  }
  if (topRoots.size === 1) {
    return Array.from(topRoots)[0];
  }
  if (entries.length > 0) {
    const parsed = parseMediaFilename(entries[0].file.name);
    if (parsed.cleanedTitle && !/^\d{1,3}$/.test(parsed.cleanedTitle)) {
      return `${parsed.cleanedTitle} (${entries.length} files)`;
    }
  }
  if (topRoots.size > 1) {
    return `${topRoots.size} Imported Folders`;
  }
  return `Imported Episodes (${entries.length})`;
}

export interface DropPlaylistResult {
  items: EpisodeQueueItem[];
  addedCount: number;
  skippedCount: number;
  torrentFiles: File[];
  subtitleFiles: File[];
  label: string;
}

/**
 * Classifies dropped files into a naturally sorted temporary playlist in the episode queue,
 * deduplicating identical files when appending to an existing temporary playlist, and separating
 * external subtitle files (.ass, .ssa, .srt, .vtt) and .torrent files cleanly from skipped junk.
 */
export function buildTemporaryDropPlaylist(
  droppedFiles: File[],
  existingQueue: EpisodeQueueItem[] = []
): DropPlaylistResult {
  const torrentFiles: File[] = [];
  const subtitleFiles: File[] = [];
  const rawVideos: RawFolderFileEntry[] = [];
  let skippedCount = 0;

  for (const file of droppedFiles) {
    if (/\.torrent$/i.test(file.name)) {
      torrentFiles.push(file);
      continue;
    }
    if (isExternalSubtitleFilename(file.name)) {
      subtitleFiles.push(file);
      continue;
    }
    if (!isPlayableVideoFilename(file.name)) {
      skippedCount += 1;
      continue;
    }
    const relPath =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    rawVideos.push({ file, relativePath: relPath });
  }

  // Merge existing queue + newly dropped videos with conservative deduplication
  const seenKeys = new Set<string>();
  const combinedEntries: RawFolderFileEntry[] = [];

  for (const existing of existingQueue) {
    const key = `${existing.fileName}::${existing.fileSize}::${existing.file.lastModified}`;
    seenKeys.add(key);
    combinedEntries.push({ file: existing.file, relativePath: existing.relativePath });
  }

  let addedCount = 0;
  for (const entry of rawVideos) {
    const key = `${entry.file.name}::${entry.file.size}::${entry.file.lastModified}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    combinedEntries.push(entry);
    addedCount += 1;
  }

  const items = buildSortedEpisodeQueue(combinedEntries);

  let label = `Temporary Playlist (${items.length})`;
  if (items.length > 0) {
    const firstParsed = parseMediaFilename(items[0].fileName);
    const sameShow =
      Boolean(firstParsed.cleanedTitle) &&
      items.every((it) => {
        const p = parseMediaFilename(it.fileName);
        return (
          p.cleanedTitle.toLowerCase() === firstParsed.cleanedTitle.toLowerCase()
        );
      });
    if (sameShow && firstParsed.cleanedTitle) {
      label = `${firstParsed.cleanedTitle} · Temporary Playlist`;
    }
  }

  return {
    items,
    addedCount,
    skippedCount,
    torrentFiles,
    subtitleFiles,
    label,
  };
}

function getFileStemLower(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '').trim().toLowerCase();
}

function getSubtitleFormatRank(fileName: string): number {
  const m = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = m ? m[1] : '';
  if (ext === 'ass') return 0;
  if (ext === 'ssa') return 1;
  if (ext === 'vtt') return 2;
  return 3;
}

/**
 * Builds a stable lookup key for pairing local File objects with companion sidecar subtitles.
 * When `relativePath` is supplied (folder imports), scopes the key by folder path so
 * identically sized/modified filenames in different season folders never collide.
 */
export function getLocalFileSidecarKey(file: File, relativePath?: string): string {
  const baseKey = `${file.name}::${file.size}::${file.lastModified}`;
  if (!relativePath) return baseKey;
  const normalizedPath = relativePath.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
  return `${normalizedPath}::${baseKey}`;
}

/**
 * Matches sidecar subtitle files (.ass, .ssa, .srt, .vtt) that belong to a given video file,
 * preferring exact stem matches (including language suffixes like `ep01.en.ass` or `ep01.ja.srt`),
 * falling back to unambiguous episode-number matches, and sorting rich ASS/SSA tracks first.
 */
export function matchSidecarSubtitlesForVideo(
  videoFileName: string,
  subtitleFiles: File[]
): File[] {
  if (!videoFileName || subtitleFiles.length === 0) return [];
  const videoStem = getFileStemLower(videoFileName);
  const videoParsed = parseMediaFilename(videoFileName);

  const scored: Array<{ file: File; tier: number; formatRank: number }> = [];

  for (const sub of subtitleFiles) {
    if (!isExternalSubtitleFilename(sub.name)) continue;
    const subStem = getFileStemLower(sub.name);
    if (!subStem) continue;

    let tier = -1;
    if (subStem === videoStem) {
      tier = 0;
    } else if (
      videoStem.length >= 2 &&
      subStem.startsWith(videoStem) &&
      /^[\s._\-(\[]/.test(subStem.slice(videoStem.length))
    ) {
      tier = 1;
    } else if (videoParsed.episode !== null) {
      const subParsed = parseMediaFilename(sub.name);
      if (
        subParsed.episode !== null &&
        subParsed.episode === videoParsed.episode &&
        (videoParsed.season === null ||
          subParsed.season === null ||
          subParsed.season === videoParsed.season)
      ) {
        tier = 2;
      }
    }

    if (tier >= 0) {
      scored.push({
        file: sub,
        tier,
        formatRank: getSubtitleFormatRank(sub.name),
      });
    }
  }

  scored.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.formatRank - b.formatRank ||
      naturalCollator.compare(a.file.name, b.file.name)
  );

  return scored.map((entry) => entry.file);
}

/**
 * Maps dropped video items to their companion subtitle files.
 * - For a single dropped video + subtitle(s), attaches all dropped subtitles (stem-matched & ASS first).
 * - For multi-video playlists, matches each video strictly to its corresponding sidecar subtitle(s).
 */
export function resolveCompanionSubtitlesForDrop(
  videoItems: EpisodeQueueItem[],
  subtitleFiles: File[]
): Map<string, File[]> {
  const result = new Map<string, File[]>();
  const validSubs = subtitleFiles.filter((f) => isExternalSubtitleFilename(f.name));
  if (videoItems.length === 0 || validSubs.length === 0) return result;

  if (videoItems.length === 1) {
    const item = videoItems[0];
    const matched = matchSidecarSubtitlesForVideo(item.fileName, validSubs);
    const matchedSet = new Set(matched);
    const remainder = validSubs
      .filter((f) => !matchedSet.has(f))
      .sort(
        (a, b) =>
          getSubtitleFormatRank(a.name) - getSubtitleFormatRank(b.name) ||
          naturalCollator.compare(a.name, b.name)
      );
    result.set(getLocalFileSidecarKey(item.file), [...matched, ...remainder]);
    return result;
  }

  for (const item of videoItems) {
    const matched = matchSidecarSubtitlesForVideo(item.fileName, validSubs);
    if (matched.length > 0) {
      result.set(getLocalFileSidecarKey(item.file), matched);
    }
  }

  return result;
}

function getNormalizedDirectoryPath(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash >= 0 ? normalized.slice(0, lastSlash).toLowerCase() : '';
}

function isNestedSubtitleFolder(videoDir: string, subDir: string): boolean {
  if (!subDir) return false;
  const rel = videoDir
    ? subDir.startsWith(`${videoDir}/`)
      ? subDir.slice(videoDir.length + 1)
      : ''
    : subDir;
  if (!rel || rel.includes('/')) return false;
  return /^(?:subs?|subtitles?|captions?|cc)$/i.test(rel);
}

/**
 * Pairs folder-imported `.ass` / `.ssa` / `.srt` / `.vtt` subtitle files with matching
 * `EpisodeQueueItem` entries while respecting season/directory boundaries so identically
 * numbered files (e.g. `Season 01/01.ass` vs `Season 02/01.mp4`) never cross-contaminate.
 */
export function resolveCompanionSubtitlesForFolder(
  videoItems: EpisodeQueueItem[],
  subtitleEntries: RawFolderFileEntry[]
): Map<string, File[]> {
  const result = new Map<string, File[]>();
  const validSubs = subtitleEntries.filter((entry) => isExternalSubtitleFilename(entry.file.name));
  if (videoItems.length === 0 || validSubs.length === 0) return result;

  // Detect any direct child `Subs/` / `Subtitles/` directory under shared root
  const subsByDir = new Map<string, File[]>();
  for (const entry of validSubs) {
    const dir = getNormalizedDirectoryPath(entry.relativePath || entry.file.name);
    const list = subsByDir.get(dir) ?? [];
    list.push(entry.file);
    subsByDir.set(dir, list);
  }

  for (const item of videoItems) {
    const videoDir = getNormalizedDirectoryPath(item.relativePath || item.fileName);
    const candidateFiles: File[] = [];

    // 1. Same directory + immediate `Subs` / `Subtitles` child folder(s)
    for (const [subDir, files] of subsByDir.entries()) {
      if (subDir === videoDir || isNestedSubtitleFolder(videoDir, subDir)) {
        candidateFiles.push(...files);
      }
    }

    let matched = matchSidecarSubtitlesForVideo(item.fileName, candidateFiles);

    // 2. If none in local folder, allow top-level/root `Subs/` folder match only when
    // stem match is exact or episode+season match is unambiguous
    if (matched.length === 0 && videoDir) {
      const rootSubs: File[] = [];
      for (const [subDir, files] of subsByDir.entries()) {
        if (subDir !== videoDir && /^(?:[^/]+\/)?(?:subs?|subtitles?)$/i.test(subDir)) {
          rootSubs.push(...files);
        }
      }
      if (rootSubs.length > 0) {
        const rootMatched = matchSidecarSubtitlesForVideo(item.fileName, rootSubs);
        if (rootMatched.length > 0) {
          matched = rootMatched;
        }
      }
    }

    // Single-video folder with companion subtitle(s) in same directory: attach remaining too
    if (matched.length === 0 && videoItems.length === 1 && candidateFiles.length > 0) {
      matched = [...candidateFiles].sort(
        (a, b) =>
          getSubtitleFormatRank(a.name) - getSubtitleFormatRank(b.name) ||
          naturalCollator.compare(a.name, b.name)
      );
    }

    if (matched.length > 0) {
      result.set(getLocalFileSidecarKey(item.file, item.relativePath), matched);
    }
  }

  return result;
}

/**
 * Pure helper to remove an episode from the temporary playlist while keeping the active index valid.
 */
export function removeEpisodeFromQueue(
  queue: EpisodeQueueItem[],
  removeIndex: number,
  currentIndex: number
): {
  nextQueue: EpisodeQueueItem[];
  nextCurrentIndex: number;
  removedActive: boolean;
} {
  if (removeIndex < 0 || removeIndex >= queue.length) {
    return { nextQueue: queue, nextCurrentIndex: currentIndex, removedActive: false };
  }
  const nextQueue = [...queue.slice(0, removeIndex), ...queue.slice(removeIndex + 1)];
  if (nextQueue.length === 0) {
    return { nextQueue: [], nextCurrentIndex: -1, removedActive: removeIndex === currentIndex };
  }
  if (removeIndex === currentIndex) {
    const nextIdx = Math.min(removeIndex, nextQueue.length - 1);
    return { nextQueue, nextCurrentIndex: nextIdx, removedActive: true };
  }
  const nextCurrentIndex = removeIndex < currentIndex ? currentIndex - 1 : currentIndex;
  return { nextQueue, nextCurrentIndex, removedActive: false };
}

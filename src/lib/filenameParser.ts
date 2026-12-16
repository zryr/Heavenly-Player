import type { ParsedFilename } from '../types/player';

const VIDEO_EXT_RE = /\.(mkv|mp4|m4v|webm|mov|avi|ts|m2ts|flv|ogm)$/i;
const RESOLUTION_RE = /\b(2160p|1440p|1080p|720p|576p|480p|360p|4K|UHD)\b/i;
const VIDEO_CODEC_RE = /\b(HEVC|H\.?265|x265|H\.?264|x264|AVC|AV1|VP9|MPEG-?2|10-?bit|Hi10P)\b/i;
const AUDIO_CODEC_RE = /\b(FLAC|Opus|AAC|AC3|EAC3|DDP5\.1|DTS-?HD|DTS|TrueHD|Atmos|MP3|Dual[-.\s]?Audio)\b/i;
const CHECKSUM_RE = /\[([0-9A-Fa-f]{8})\]/;
const SPECIAL_RE =
  /(?:^|[\s._\-\[\(])(OVA|OAD|ONA|SP|Special|NCOP|NCED|OP|ED|PV|CM|Preview|Recap|Menu)[._\s-]*(\d{0,2})(?=$|[\s._\-\]\)])/i;

function normalizeSpaces(input: string): string {
  return input
    .replace(/[_]+/g, ' ')
    .replace(/(?<=\w)\.(?=\w)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanTitleCandidate(raw: string): string {
  return normalizeSpaces(raw)
    .replace(/^[-–—.\s]+|[-–—.\s]+$/g, '')
    .replace(/\s*[-–—]\s*$/, '')
    .trim();
}

/**
 * Deterministic, pure filename parser covering anime release conventions and western TV formats:
 * - `[Group] Example Anime - 03v2 (1080p HEVC AAC) [AB12CD34].mkv`
 * - `Example.Show.S02E03.1080p.WEB-DL.mkv`
 * - `Example Anime - 03-04.mkv` (episode ranges)
 * - `Example Anime - 115.mkv` (absolute numbering)
 * - `Example Anime OVA 01.mkv` / `SP` / `00` (specials)
 * - `untitled.mkv` / ambiguous filenames
 */
export function parseMediaFilename(fileName: string): ParsedFilename {
  const baseName = fileName.replace(/^.*[\\/]/, '');
  const withoutExt = baseName.replace(VIDEO_EXT_RE, '');

  const checksumMatch = withoutExt.match(CHECKSUM_RE);
  const checksum = checksumMatch ? checksumMatch[1].toUpperCase() : null;

  const resolutionMatch = withoutExt.match(RESOLUTION_RE);
  const resolution = resolutionMatch ? resolutionMatch[1] : null;

  const videoCodecMatch = withoutExt.match(VIDEO_CODEC_RE);
  const videoCodec = videoCodecMatch ? videoCodecMatch[1] : null;

  const audioCodecMatch = withoutExt.match(AUDIO_CODEC_RE);
  const audioCodec = audioCodecMatch ? audioCodecMatch[1] : null;

  let working = withoutExt;
  let releaseGroup: string | null = null;

  // Leading [ReleaseGroup]
  const leadingGroup = working.match(/^\[([^\]]+)\]\s*/);
  if (leadingGroup) {
    releaseGroup = leadingGroup[1].trim();
    working = working.slice(leadingGroup[0].length);
  }

  // Strip trailing checksum and technical bracket/paren groups
  working = working.replace(/\[[0-9A-Fa-f]{8}\]/g, ' ');
  working = working.replace(
    /[\[(][^\]\)]*(?:1080p|720p|2160p|480p|4K|HEVC|x265|x264|H\.?264|H\.?265|AV1|AAC|FLAC|Opus|DDP|DTS|WEB-?DL|WEBRip|BluRay|BDRip|Dual[-.\s]?Audio|10bit|Multi-?Subs?)[^\]\)]*[\])]/gi,
    ' '
  );
  // Strip remaining trailing square brackets like [Multiple Subtitle]
  working = working.replace(/\s*\[[^\]]+\]\s*$/g, ' ').trim();

  let season: number | null = null;
  let episode: number | null = null;
  let episodeEnd: number | null = null;
  let releaseVersion: number | null = null;
  let isSpecial = false;
  let specialLabel: string | null = null;
  let isWesternTvPattern = false;
  let titlePart = working;

  // 1. Western S02E03 / S02E03-E04 / S2E03v2 / Show_S01E01_1080p pattern
  const westernMatch = working.match(
    /(?:^|[\s._\-\[\(])S(\d{1,2})[._\s-]*E(\d{1,3})(?:v(\d+))?(?:[-–~]E?(\d{1,3}))?(?=$|[\s._\-\]\)\(])/i
  );
  if (westernMatch) {
    isWesternTvPattern = true;
    season = Number(westernMatch[1]);
    episode = Number(westernMatch[2]);
    if (westernMatch[3]) releaseVersion = Number(westernMatch[3]);
    if (westernMatch[4]) episodeEnd = Number(westernMatch[4]);
    titlePart = working.slice(0, westernMatch.index ?? working.length);
  }

  // 2. Special markers (OVA, OAD, SP, NCOP, NCED)
  if (episode === null) {
    const spMatch = working.match(SPECIAL_RE);
    if (spMatch) {
      isSpecial = true;
      specialLabel = spMatch[2] ? `${spMatch[1]} ${spMatch[2]}`.trim() : spMatch[1].trim();
      if (spMatch[2]) {
        episode = Number(spMatch[2]);
      }
      titlePart = working.slice(0, spMatch.index ?? working.length);
    }
  }

  // 3. Anime range pattern: `Title - 03-04` or `Title - 03~04`
  if (episode === null) {
    const rangeMatch = working.match(
      /(?:[-–—]|\bEp?\.?)\s*(\d{1,4})(?:v(\d+))?\s*[-–~]\s*(\d{1,4})\b/i
    );
    if (rangeMatch) {
      episode = Number(rangeMatch[1]);
      if (rangeMatch[2]) releaseVersion = Number(rangeMatch[2]);
      episodeEnd = Number(rangeMatch[3]);
      titlePart = working.slice(0, rangeMatch.index ?? working.length);
    }
  }

  // 4. Standard anime episode pattern: `Title - 03v2`, `Title - 115`, `Title Ep 03`
  if (episode === null) {
    const animeEpMatch = working.match(
      /(?:[-–—]\s*|\bEp(?:isode)?\.?\s*)(\d{1,4})(?:v(\d+))?(?=\s|$|[(\[])/i
    );
    if (animeEpMatch) {
      episode = Number(animeEpMatch[1]);
      if (animeEpMatch[2]) releaseVersion = Number(animeEpMatch[2]);
      titlePart = working.slice(0, animeEpMatch.index ?? working.length);
    }
  }

  // 5. Season indicator inside titlePart (e.g. `Re Zero S2`, `Season 2`, `2nd Season`)
  if (season === null) {
    const seasonInTitle = titlePart.match(
      /\b(?:Season\s*(\d{1,2})|S(\d{1,2})|(\d)(?:nd|rd|th)\s+Season)\b/i
    );
    if (seasonInTitle) {
      season = Number(seasonInTitle[1] ?? seasonInTitle[2] ?? seasonInTitle[3]);
    }
  }

  // Strip stray technical tokens from titlePart (useful for dot-separated western releases)
  let cleaned = titlePart
    .replace(/\b(2160p|1440p|1080p|720p|480p|WEB-?DL|WEBRip|BluRay|BDRip|HDRip|x264|x265|HEVC|H\.?264|H\.?265|AAC|FLAC|DDP5\.1|AC3|Dual[-.\s]?Audio)\b.*$/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ');
  cleaned = cleanTitleCandidate(cleaned);

  // Check episode 00 as special
  if (episode === 0 && !isSpecial) {
    isSpecial = true;
    specialLabel = 'Episode 00';
  }

  const isAbsoluteNumbering = episode !== null && episode >= 50 && season === null;

  // Determine whether this filename actually looks like anime rather than western TV
  // Note: S02E03 alone does NOT classify a title as anime.
  const hasAnimeSignals = Boolean(
    releaseGroup ||
      checksum ||
      (!isWesternTvPattern && episode !== null) ||
      /\b(dual[\s.-]?audio|hi10p|fansub|subsplease|erai-raws|judas|ember|commie|horriblesubs)\b/i.test(
        withoutExt
      )
  );
  const isLikelyAnime = hasAnimeSignals && !(isWesternTvPattern && !releaseGroup && !checksum);

  const reviewReasons: string[] = [];
  if (!cleaned || /^(untitled|video|movie|clip|recording|img|vid)$/i.test(cleaned)) {
    reviewReasons.push('Filename has no recognizable show title');
  }
  if (episode === null) {
    reviewReasons.push('No episode number detected');
  }
  if (episodeEnd !== null) {
    reviewReasons.push(`Multi-episode range (${episode}-${episodeEnd}) requires confirmation`);
  }
  if (isSpecial) {
    reviewReasons.push(`Special release (${specialLabel ?? 'Special'}) requires manual mapping`);
  }
  if (isAbsoluteNumbering) {
    reviewReasons.push(`Absolute numbering (Ep ${episode}) may map to a specific season`);
  }
  if (isWesternTvPattern && !isLikelyAnime) {
    reviewReasons.push('Western SxxExx naming detected — confirm if this is an anime');
  }

  return {
    rawName: baseName,
    releaseGroup,
    title: cleaned || withoutExt,
    cleanedTitle: cleaned,
    season,
    episode,
    episodeEnd,
    releaseVersion,
    isSpecial,
    specialLabel,
    isAbsoluteNumbering,
    resolution,
    videoCodec,
    audioCodec,
    checksum,
    isWesternTvPattern,
    isLikelyAnime,
    needsReview: reviewReasons.length > 0,
    reviewReasons,
  };
}

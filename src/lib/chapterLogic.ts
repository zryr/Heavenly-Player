import type {
  MediaChapter,
  NormalizedChapter,
  SkipCueInterval,
  SkipCueKind,
} from '../types/player';

/**
 * Normalizes a chapter title by stripping leading numbering/indices, bracketed noise,
 * and punctuation so explicit OP/ED/Intro/Outro labels match reliably.
 */
export function normalizeChapterLabel(rawTitle: string): string {
  return rawTitle
    .trim()
    .toLowerCase()
    .replace(/^\d+\s*[.):\-–—]\s*/, '')
    .replace(/[[\]()]/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const INTRO_PATTERNS = [
  /^opening$/,
  /^opening\s+\d+$/,
  /^opening\s+(theme|credits|song|sequence|title)$/,
  /^intro$/,
  /^intro\s+\d+$/,
  /^op$/,
  /^op\s*\d+$/,
  /^op\s+(theme|credits)$/,
];

const OUTRO_PATTERNS = [
  /^ending$/,
  /^ending\s+\d+$/,
  /^ending\s+(theme|credits|song|sequence)$/,
  /^outro$/,
  /^outro\s+\d+$/,
  /^ed$/,
  /^ed\s*\d+$/,
  /^ed\s+(theme|credits)$/,
  /^end\s+credits$/,
];

export function classifyChapterSkipKind(rawTitle: string): SkipCueKind | null {
  const norm = normalizeChapterLabel(rawTitle);
  if (!norm) return null;
  if (INTRO_PATTERNS.some((re) => re.test(norm))) return 'intro';
  if (OUTRO_PATTERNS.some((re) => re.test(norm))) return 'outro';
  return null;
}

/**
 * Extracts confident Skip Intro / Skip Outro intervals from container chapters.
 *
 * Rules:
 * - Only accepts chapters explicitly labeled Opening, Ending, Intro, Outro, OP, or ED.
 * - Validates start and end times against total media duration.
 * - Falls back to the next chapter's start ONLY when it produces a plausible, bounded interval.
 * - Omits any cue whose label or endpoint is uncertain.
 */
export function extractConfidentSkipCues(
  chapters: MediaChapter[],
  durationSec: number
): SkipCueInterval[] {
  if (!Array.isArray(chapters) || chapters.length === 0 || !Number.isFinite(durationSec) || durationSec <= 0) {
    return [];
  }

  const sorted = [...chapters]
    .filter((c) => Number.isFinite(c.start) && c.start >= 0 && c.start < durationSec)
    .sort((a, b) => a.start - b.start);

  const cues: SkipCueInterval[] = [];
  // Reasonable upper bound: standard anime OP/ED is ~90s; allow up to 240s, or 65% of short clips
  const maxIntervalSec = Math.min(240, Math.max(12, durationSec * 0.65));

  for (let i = 0; i < sorted.length; i++) {
    const ch = sorted[i];
    const kind = classifyChapterSkipKind(ch.title);
    if (!kind) continue;

    const start = Math.max(0, ch.start);
    let end: number | null = null;

    if (Number.isFinite(ch.end) && ch.end > start + 1 && ch.end <= durationSec + 0.5) {
      end = Math.min(durationSec, ch.end);
    } else if (i + 1 < sorted.length) {
      const nextStart = sorted[i + 1].start;
      if (Number.isFinite(nextStart) && nextStart > start + 1 && nextStart <= durationSec + 0.5) {
        end = Math.min(durationSec, nextStart);
      }
    }

    // Without a known endpoint (e.g. final chapter with no end time and no next chapter), do not guess!
    if (end === null) continue;

    const span = end - start;
    const minSpan = durationSec >= 60 ? 10 : 2;
    if (span < minSpan || span > maxIntervalSec) continue;

    cues.push({
      kind,
      label: kind === 'intro' ? 'Skip Intro' : 'Skip Outro',
      start,
      end,
      chapterTitle: ch.title,
    });
  }

  return cues;
}

/**
 * Returns the active skip cue for the current playhead time, or null when outside confident bounds.
 * Leaves a tiny 0.4s margin before `end` so clicking Skip never jumps backward or into a dead frame.
 */
export function findActiveSkipCue(
  cues: SkipCueInterval[],
  currentTimeSec: number
): SkipCueInterval | null {
  for (const cue of cues) {
    if (currentTimeSec >= cue.start && currentTimeSec < cue.end - 0.4) {
      return cue;
    }
  }
  return null;
}

/**
 * Normalizes container chapters for timeline segmentation, seekbar hover previews, and the
 * TransportBar Chapters dropdown, linking each chapter to its matching Skip Intro/Outro cue.
 */
export function normalizeChaptersForDisplay(
  chapters: MediaChapter[],
  durationSec: number,
  skipCues?: SkipCueInterval[]
): NormalizedChapter[] {
  if (!Array.isArray(chapters) || chapters.length === 0) return [];
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;

  const sorted = [...chapters]
    .filter((c) => Number.isFinite(c.start) && c.start >= 0 && (safeDuration === 0 || c.start < safeDuration))
    .sort((a, b) => a.start - b.start);

  if (sorted.length === 0) return [];

  const resolvedSkipCues =
    skipCues ?? (safeDuration > 0 ? extractConfidentSkipCues(sorted, safeDuration) : []);

  return sorted.map((ch, idx) => {
    const start = Math.max(0, ch.start);
    const nextStart = idx + 1 < sorted.length ? sorted[idx + 1].start : safeDuration;
    let end =
      Number.isFinite(ch.end) && ch.end > start
        ? safeDuration > 0
          ? Math.min(safeDuration, ch.end)
          : ch.end
        : Math.max(start, nextStart);
    if (idx + 1 < sorted.length && end > nextStart && nextStart > start) {
      end = nextStart;
    }

    const trimmedTitle = (ch.title || '').trim();
    const title = trimmedTitle || `Chapter ${idx + 1}`;
    const matchedCue =
      resolvedSkipCues.find(
        (cue) => Math.abs(cue.start - start) <= 0.75
      ) ?? null;

    return {
      id: `ch-${idx}-${Math.round(start * 100)}`,
      index: idx,
      title,
      start,
      end,
      duration: Math.max(0, end - start),
      skipKind: matchedCue?.kind ?? classifyChapterSkipKind(title),
      skipCue: matchedCue,
    };
  });
}

/**
 * Returns the chapter containing `timeSec`, or null if no chapter covers that timestamp.
 */
export function findActiveChapter(
  chapters: NormalizedChapter[],
  timeSec: number
): NormalizedChapter | null {
  if (!chapters.length || !Number.isFinite(timeSec) || timeSec < 0) return null;
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    const isLast = i === chapters.length - 1;
    if (timeSec >= ch.start && (timeSec < ch.end || (isLast && timeSec <= ch.end + 0.5))) {
      return ch;
    }
  }
  // If playhead is slightly past the final chapter's recorded end, keep the last chapter active
  const last = chapters[chapters.length - 1];
  if (timeSec >= last.start) return last;
  return null;
}

/**
 * Computes clamped [0..1] progress through a single chapter.
 */
export function getChapterProgressRatio(chapter: NormalizedChapter, timeSec: number): number {
  if (chapter.duration <= 0 || !Number.isFinite(timeSec)) return 0;
  return Math.max(0, Math.min(1, (timeSec - chapter.start) / chapter.duration));
}

export interface ChapterStepResult {
  chapter: NormalizedChapter;
  restartedCurrent: boolean;
}

/**
 * Resolves the target chapter when stepping forward or backward via keyboard shortcuts.
 * - `next`: jumps to the first chapter starting strictly after `currentTimeSec + 0.5s`.
 * - `prev`: if currently more than `restartThresholdSec` into the active chapter, restarts
 *   the active chapter; otherwise jumps to the previous chapter (or stays on chapter 0).
 */
export function resolveChapterStepTarget(
  chapters: NormalizedChapter[],
  currentTimeSec: number,
  direction: 'next' | 'prev',
  restartThresholdSec = 3
): ChapterStepResult | null {
  if (!chapters.length || !Number.isFinite(currentTimeSec)) return null;
  const safeTime = Math.max(0, currentTimeSec);

  if (direction === 'next') {
    const next = chapters.find((ch) => ch.start > safeTime + 0.5) ?? null;
    return next ? { chapter: next, restartedCurrent: false } : null;
  }

  const active = findActiveChapter(chapters, safeTime);
  if (!active) {
    // Before first chapter: jump to first chapter
    return { chapter: chapters[0], restartedCurrent: false };
  }

  if (safeTime - active.start > restartThresholdSec) {
    return { chapter: active, restartedCurrent: true };
  }

  if (active.index > 0) {
    return { chapter: chapters[active.index - 1], restartedCurrent: false };
  }

  return { chapter: active, restartedCurrent: true };
}

function formatChapterTimestampToken(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Filters normalized chapters by a case-insensitive multi-token query matching
 * chapter title, chapter number (`1`, `01`, `#1`), formatted start time, and
 * skip-cue keywords (`intro`, `opening`, `outro`, `ending`).
 */
export function filterChapters(
  chapters: NormalizedChapter[],
  query: string
): NormalizedChapter[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return chapters;

  return chapters.filter((ch) => {
    const num = String(ch.index + 1);
    const padded = num.padStart(2, '0');
    const skipKeywords =
      ch.skipKind === 'intro'
        ? 'intro opening op skip'
        : ch.skipKind === 'outro'
        ? 'outro ending ed credits skip'
        : '';

    const haystack = [
      ch.title,
      normalizeChapterLabel(ch.title),
      num,
      padded,
      `#${num}`,
      `#${padded}`,
      `chapter ${num}`,
      formatChapterTimestampToken(ch.start),
      skipKeywords,
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((tok) => haystack.includes(tok));
  });
}

export interface SearchHighlightSegment {
  text: string;
  matched: boolean;
}

/**
 * Splits text into plain and matched segments for safe React highlighting
 * of search tokens inside chapter titles.
 */
export function splitChapterMatchSegments(
  text: string,
  query: string
): SearchHighlightSegment[] {
  const tokens = Array.from(
    new Set(
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 0)
    )
  ).sort((a, b) => b.length - a.length);

  if (!text || tokens.length === 0) {
    return [{ text, matched: false }];
  }

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const segments: SearchHighlightSegment[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ text: text.slice(lastIdx, match.index), matched: false });
    }
    segments.push({ text: match[0], matched: true });
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    segments.push({ text: text.slice(lastIdx), matched: false });
  }

  return segments.length > 0 ? segments : [{ text, matched: false }];
}


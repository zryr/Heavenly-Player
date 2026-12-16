import type {
  MediaSubtitleTrack,
  SubtitlePreference,
  SubtitleRole,
  TranscriptCue,
} from '../types/player';

/**
 * Strips ASS override tags ({\an8}, {\pos(...)}, {\i1}, etc.) and converts \N/\n to newlines.
 */
export function cleanAssText(raw: string): string {
  return raw
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/\r/g, '')
    .trim();
}

function parseAssTimestamp(ts: string): number {
  const m = ts.trim().match(/^(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  const fracRaw = m[4] ?? '0';
  const frac = fracRaw.length === 2 ? Number(fracRaw) / 100 : Number(fracRaw) / 1000;
  return h * 3600 + min * 60 + sec + frac;
}

function parseVttSrtTimestamp(ts: string): number {
  const cleaned = ts.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(cleaned) || 0;
}

/**
 * Parses full ASS or SSA script text into sorted TranscriptCue[].
 * Handles overlapping cues by preserving all non-empty dialogue lines sorted by start time.
 */
export function parseAssToCues(content: string): TranscriptCue[] {
  const lines = content.split(/\r?\n/);
  let inEvents = false;
  let formatFields: string[] = [
    'layer',
    'start',
    'end',
    'style',
    'name',
    'marginl',
    'marginr',
    'marginv',
    'effect',
    'text',
  ];

  const cues: TranscriptCue[] = [];
  let seq = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    if (/^\[events\]/i.test(line)) {
      inEvents = true;
      continue;
    }
    if (/^\[.+\]$/.test(line)) {
      inEvents = false;
      continue;
    }
    if (!inEvents) continue;

    if (/^Format:/i.test(line)) {
      formatFields = line
        .slice(7)
        .split(',')
        .map((f) => f.trim().toLowerCase());
      continue;
    }

    if (/^Dialogue:/i.test(line)) {
      const payload = line.slice(9).trimStart();
      const fieldCount = formatFields.length;
      const parts: string[] = [];
      let cursor = 0;
      for (let i = 0; i < fieldCount - 1; i++) {
        const comma = payload.indexOf(',', cursor);
        if (comma === -1) break;
        parts.push(payload.slice(cursor, comma).trim());
        cursor = comma + 1;
      }
      parts.push(payload.slice(cursor));

      const getField = (name: string) => {
        const idx = formatFields.indexOf(name);
        return idx >= 0 && idx < parts.length ? parts[idx] : '';
      };

      const start = parseAssTimestamp(getField('start'));
      const end = parseAssTimestamp(getField('end'));
      const rawText = getField('text');
      // Skip vector drawing commands ({\p1}...{\p0})
      if (/\{\\p[1-9]\d*/.test(rawText)) continue;
      const text = cleanAssText(rawText);
      if (!text) continue;

      const speaker = getField('name') || undefined;
      const style = getField('style') || undefined;

      cues.push({
        id: `cue-${seq}`,
        index: seq,
        start,
        end: Math.max(end, start + 0.05),
        text,
        speaker,
        style,
      });
      seq += 1;
    }
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues.map((cue, idx) => ({ ...cue, index: idx, id: `cue-${idx}` }));
}

export function parseSrtOrVttToCues(content: string): TranscriptCue[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: TranscriptCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;
    if (/^WEBVTT/i.test(lines[0]) || /^NOTE\b/i.test(lines[0]) || /^STYLE\b/i.test(lines[0])) {
      continue;
    }

    let timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const timeLine = lines[timeIdx];
    const match = timeLine.match(
      /(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/
    );
    if (!match) continue;

    const start = parseVttSrtTimestamp(match[1]);
    const end = parseVttSrtTimestamp(match[2]);
    const textLines = lines
      .slice(timeIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();

    if (!textLines) continue;
    cues.push({
      id: `cue-${cues.length}`,
      index: cues.length,
      start,
      end: Math.max(end, start + 0.05),
      text: textLines,
    });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues.map((cue, idx) => ({ ...cue, index: idx, id: `cue-${idx}` }));
}

export function parseSubtitleContentToCues(
  content: string,
  format: 'ass' | 'ssa' | 'srt' | 'vtt' | 'text'
): TranscriptCue[] {
  if (format === 'ass' || format === 'ssa' || /\[Events\]/i.test(content)) {
    return parseAssToCues(content);
  }
  return parseSrtOrVttToCues(content);
}

/**
 * Converts plain SRT/VTT cues to a clean ASS script so external SRT/VTT files
 * can also render through libass (or seamlessly through the text renderer).
 */
export function cuesToAssScript(cues: TranscriptCue[], title = 'External Subtitles'): string {
  const fmt = (sec: number) => {
    const safe = Math.max(0, sec);
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = Math.floor(safe % 60);
    const cs = Math.floor((safe - Math.floor(safe)) * 100);
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };

  const header = [
    '[Script Info]',
    `Title: ${title}`,
    'ScriptType: v4.00+',
    'PlayResX: 1280',
    'PlayResY: 720',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Default,Liberation Sans,46,&H00FFFFFF,&H000000FF,&H0012101A,&H80000000,-1,0,0,0,100,100,0,0,1,2.8,1.2,2,44,44,40,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  for (const cue of cues) {
    const escaped = cue.text.replace(/\r?\n/g, '\\N');
    header.push(`Dialogue: 0,${fmt(cue.start)},${fmt(cue.end)},Default,,0,0,0,,${escaped}`);
  }
  return header.join('\n');
}

/**
 * Returns all cues currently active at `mediaTimeSec` given a signed `delaySec`
 * (positive delay = cues appear later, so effective cue window is [start + delay, end + delay]).
 */
export function getActiveCuesAtTime(
  cues: TranscriptCue[],
  mediaTimeSec: number,
  delaySec: number
): TranscriptCue[] {
  const active: TranscriptCue[] = [];
  for (const cue of cues) {
    const s = cue.start + delaySec;
    const e = cue.end + delaySec;
    if (mediaTimeSec >= s && mediaTimeSec <= e) {
      active.push(cue);
    }
  }
  return active;
}

/**
 * Picks the primary active cue index for transcript highlighting.
 * When multiple cues overlap (e.g. a persistent top sign and a bottom dialogue line),
 * prefers the most recently started dialogue cue so the transcript highlights speech accurately.
 */
export function findPrimaryActiveCueIndex(
  cues: TranscriptCue[],
  mediaTimeSec: number,
  delaySec: number
): number {
  let bestIdx = -1;
  let bestScore = -Infinity;

  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    const s = cue.start + delaySec;
    const e = cue.end + delaySec;
    if (mediaTimeSec >= s && mediaTimeSec <= e) {
      const isSign = /sign/i.test(cue.style ?? '');
      // Prefer dialogue over long-running signs, and prefer the latest-starting cue
      const score = (isSign ? 0 : 1000) + cue.start;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
  }
  return bestIdx;
}

/**
 * Computes the absolute signed subtitle delay (in milliseconds) to align `cue`
 * so that it starts at `capturedPlayheadSec`.
 * Positive = later, Negative = earlier.
 */
export function computeAlignedSubtitleDelayMs(
  capturedPlayheadSec: number,
  cueOriginalStartSec: number
): number {
  return Math.round((capturedPlayheadSec - cueOriginalStartSec) * 1000);
}

export interface SubtitleSelectionResolution {
  selectedTrack: MediaSubtitleTrack | null;
  shouldOpenPicker: boolean;
  nextPreference: SubtitlePreference;
  reason: 'explicit-off' | 'matched' | 'missing-open-picker' | 'missing-suppressed' | 'no-tracks';
}

/**
 * Resolves initial subtitle selection for a newly opened file using saved preferences.
 *
 * Rules:
 * - If user explicitly turned subtitles Off -> stay Off, never open picker.
 * - If subtitles were On -> match preferred language + role (or language if role unspecified).
 * - If matching track is unavailable on this file:
 *   - If `suppressNextAutoPicker` is true -> do not auto-open picker, and clear the one-file suppression?
 *     Wait: brief says: "If I dismiss it without choosing, suppress the automatic picker on the next imported file."
 *     So when suppressed on this next file, we don't open the picker. We keep the saved preference intact so
 *     matching files still auto-select!
 *   - Otherwise -> open picker automatically once.
 */
export function resolveInitialSubtitleSelection(
  tracks: MediaSubtitleTrack[],
  pref: SubtitlePreference
): SubtitleSelectionResolution {
  if (!pref.enabled) {
    return {
      selectedTrack: null,
      shouldOpenPicker: false,
      nextPreference: pref,
      reason: 'explicit-off',
    };
  }

  if (tracks.length === 0) {
    return {
      selectedTrack: null,
      shouldOpenPicker: false,
      nextPreference: pref,
      reason: 'no-tracks',
    };
  }

  // First-time default when enabled with no preferred language yet: pick English dialogue or first track
  if (!pref.language) {
    const englishDialogue =
      tracks.find((t) => t.language === 'en' && t.role === 'dialogue') ??
      tracks.find((t) => t.language === 'en') ??
      tracks[0];
    return {
      selectedTrack: englishDialogue,
      shouldOpenPicker: false,
      nextPreference: pref,
      reason: 'matched',
    };
  }

  // Exact match on language + role
  let match: MediaSubtitleTrack | undefined;
  if (pref.role && pref.role !== 'unknown') {
    match = tracks.find(
      (t) => t.language === pref.language && t.role === pref.role
    );
  }
  // If role wasn't specifically Signs/Forced/SDH, fall back to same language dialogue
  if (!match && (!pref.role || pref.role === 'dialogue' || pref.role === 'unknown')) {
    match = tracks.find(
      (t) => t.language === pref.language && t.role === 'dialogue'
    );
  }
  // If no role preference, match any non-commentary track in that language
  if (!match && !pref.role) {
    match = tracks.find(
      (t) => t.language === pref.language && t.role !== 'commentary'
    );
  }

  if (match) {
    return {
      selectedTrack: match,
      shouldOpenPicker: false,
      nextPreference: {
        ...pref,
        suppressNextAutoPicker: false,
      },
      reason: 'matched',
    };
  }

  // Preferred track unavailable on this file
  if (pref.suppressNextAutoPicker) {
    return {
      selectedTrack: null,
      shouldOpenPicker: false,
      nextPreference: {
        ...pref,
        suppressNextAutoPicker: false,
      },
      reason: 'missing-suppressed',
    };
  }

  return {
    selectedTrack: null,
    shouldOpenPicker: true,
    nextPreference: pref,
    reason: 'missing-open-picker',
  };
}

/**
 * Called when the viewer dismisses the auto-opened subtitle picker without choosing a track.
 * Does NOT overwrite saved language/role or turn subtitles off; sets `suppressNextAutoPicker = true`.
 */
export function applySubtitlePickerDismissed(pref: SubtitlePreference): SubtitlePreference {
  return {
    ...pref,
    suppressNextAutoPicker: true,
  };
}

/**
 * Called when the viewer explicitly selects a track or explicitly turns subtitles Off.
 */
export function applyExplicitSubtitleChoice(
  pref: SubtitlePreference,
  track: MediaSubtitleTrack | null
): SubtitlePreference {
  if (!track) {
    return {
      ...pref,
      enabled: false,
      suppressNextAutoPicker: false,
    };
  }
  return {
    ...pref,
    enabled: true,
    language: track.language !== 'und' ? track.language : pref.language,
    role: track.role !== 'unknown' ? track.role : ('dialogue' as SubtitleRole),
    suppressNextAutoPicker: false,
  };
}

export interface TranscriptMatchSegment {
  text: string;
  matched: boolean;
}

function formatCueSearchTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Filters transcript dialogue cues using case-insensitive multi-token matching across
 * dialogue text, speaker label, and effective timestamp (accounting for current delaySec).
 */
export function filterTranscriptCues(
  cues: TranscriptCue[],
  rawQuery: string,
  delaySec = 0
): TranscriptCue[] {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return cues;

  return cues.filter((cue) => {
    const effectiveStart = Math.max(0, cue.start + delaySec);
    const haystack = [
      cue.text,
      cue.speaker ?? '',
      formatCueSearchTimestamp(effectiveStart),
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/**
 * Splits a transcript cue text or speaker string into matched and unmatched segments
 * for accessible `<mark>` highlighting without mutating original casing or line breaks.
 */
export function splitTranscriptMatchSegments(
  text: string,
  rawQuery: string
): TranscriptMatchSegment[] {
  if (!text) return [{ text: '', matched: false }];
  const tokens = Array.from(
    new Set(
      rawQuery
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 0)
    )
  ).sort((a, b) => b.length - a.length);

  if (tokens.length === 0) {
    return [{ text, matched: false }];
  }

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex).filter((p) => p.length > 0);
  if (parts.length === 0) return [{ text, matched: false }];

  const lowerSet = new Set(tokens);
  return parts.map((part) => ({
    text: part,
    matched: lowerSet.has(part.toLowerCase()),
  }));
}

export type SubtitleExportFormat = 'srt' | 'vtt';

function formatSubtitleClock(sec: number, separator: ',' | '.'): string {
  const clampedMs = Math.max(0, Math.round((Number.isFinite(sec) ? sec : 0) * 1000));
  const ms = clampedMs % 1000;
  const totalSec = Math.floor(clampedMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function formatSrtTimestamp(sec: number): string {
  return formatSubtitleClock(sec, ',');
}

export function formatVttTimestamp(sec: number): string {
  return formatSubtitleClock(sec, '.');
}

interface ShiftedExportCue {
  start: number;
  end: number;
  text: string;
  speaker?: string;
}

function buildShiftedExportCues(cues: TranscriptCue[], delaySec: number): ShiftedExportCue[] {
  const safeDelay = Number.isFinite(delaySec) ? delaySec : 0;
  const out: ShiftedExportCue[] = [];

  for (const cue of cues) {
    const rawStart = cue.start + safeDelay;
    const rawEnd = cue.end + safeDelay;
    // Skip cues shifted entirely before timeline zero
    if (rawEnd <= 0.001) continue;
    const start = Math.max(0, rawStart);
    const end = Math.max(start + 0.05, rawEnd);
    const text = cue.text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!text) continue;
    out.push({
      start,
      end,
      text,
      speaker: cue.speaker?.trim() || undefined,
    });
  }

  out.sort((a, b) => a.start - b.start || a.end - b.end);
  return out;
}

/**
 * Exports parsed transcript cues with the active timing offset applied into standard SubRip (.srt).
 */
export function exportCuesToSrt(cues: TranscriptCue[], delaySec = 0): string {
  const shifted = buildShiftedExportCues(cues, delaySec);
  if (shifted.length === 0) return '';
  return (
    shifted
      .map(
        (cue, idx) =>
          `${idx + 1}\n${formatSrtTimestamp(cue.start)} --> ${formatSrtTimestamp(cue.end)}\n${cue.text}`
      )
      .join('\n\n') + '\n'
  );
}

/**
 * Exports parsed transcript cues with the active timing offset applied into standard WebVTT (.vtt).
 * Includes `<v Speaker>` voice tags when speaker metadata is present.
 */
export function exportCuesToVtt(cues: TranscriptCue[], delaySec = 0): string {
  const shifted = buildShiftedExportCues(cues, delaySec);
  if (shifted.length === 0) return 'WEBVTT\n';
  const body = shifted
    .map((cue) => {
      const safeSpeaker = cue.speaker?.replace(/[<>]/g, '').trim();
      const textPayload = safeSpeaker ? `<v ${safeSpeaker}>${cue.text}` : cue.text;
      return `${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(cue.end)}\n${textPayload}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}\n`;
}

/**
 * Builds a clean, filesystem-safe filename for exported synced subtitles.
 */
export function buildSubtitleExportFilename(
  trackLabel: string | null | undefined,
  videoFileName: string | null | undefined,
  format: SubtitleExportFormat,
  delayMs = 0
): string {
  const sourceBase = (videoFileName || trackLabel || 'subtitles')
    .replace(/\s*\(External [^)]+\)\s*$/i, '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '')
    .slice(0, 64) || 'subtitles';

  const roundedMs = Math.round(Number.isFinite(delayMs) ? delayMs : 0);
  const offsetTag =
    roundedMs === 0
      ? ''
      : `.synced-${roundedMs > 0 ? 'plus' : 'minus'}${Math.abs(roundedMs)}ms`;

  return `${sourceBase}${offsetTag}.${format}`;
}



import type { AudioRole, PlaybackDiagnostics, SubtitleRole } from '../types/player';

const ISO_TO_LABEL: Record<string, { code: string; label: string }> = {
  ja: { code: 'ja', label: 'Japanese' },
  jpn: { code: 'ja', label: 'Japanese' },
  jap: { code: 'ja', label: 'Japanese' },
  en: { code: 'en', label: 'English' },
  eng: { code: 'en', label: 'English' },
  es: { code: 'es', label: 'Spanish' },
  spa: { code: 'es', label: 'Spanish' },
  fr: { code: 'fr', label: 'French' },
  fra: { code: 'fr', label: 'French' },
  fre: { code: 'fr', label: 'French' },
  de: { code: 'de', label: 'German' },
  deu: { code: 'de', label: 'German' },
  ger: { code: 'de', label: 'German' },
  it: { code: 'it', label: 'Italian' },
  ita: { code: 'it', label: 'Italian' },
  pt: { code: 'pt', label: 'Portuguese' },
  por: { code: 'pt', label: 'Portuguese' },
  ru: { code: 'ru', label: 'Russian' },
  rus: { code: 'ru', label: 'Russian' },
  ko: { code: 'ko', label: 'Korean' },
  kor: { code: 'ko', label: 'Korean' },
  zh: { code: 'zh', label: 'Chinese' },
  zho: { code: 'zh', label: 'Chinese' },
  chi: { code: 'zh', label: 'Chinese' },
  ar: { code: 'ar', label: 'Arabic' },
  ara: { code: 'ar', label: 'Arabic' },
  pl: { code: 'pl', label: 'Polish' },
  pol: { code: 'pl', label: 'Polish' },
  nl: { code: 'nl', label: 'Dutch' },
  nld: { code: 'nl', label: 'Dutch' },
  dut: { code: 'nl', label: 'Dutch' },
  sv: { code: 'sv', label: 'Swedish' },
  swe: { code: 'sv', label: 'Swedish' },
  tr: { code: 'tr', label: 'Turkish' },
  tur: { code: 'tr', label: 'Turkish' },
  vi: { code: 'vi', label: 'Vietnamese' },
  vie: { code: 'vi', label: 'Vietnamese' },
  id: { code: 'id', label: 'Indonesian' },
  ind: { code: 'id', label: 'Indonesian' },
  th: { code: 'th', label: 'Thai' },
  tha: { code: 'th', label: 'Thai' },
  hi: { code: 'hi', label: 'Hindi' },
  hin: { code: 'hi', label: 'Hindi' },
};

const NAME_TO_LANGUAGE: Array<{ pattern: RegExp; code: string; label: string }> = [
  { pattern: /\b(japanese|jpn|jp|nihongo|日本語)\b/i, code: 'ja', label: 'Japanese' },
  { pattern: /\b(english|eng|en-us|en-gb|dub)\b/i, code: 'en', label: 'English' },
  { pattern: /\b(spanish|español|espanol|castellano|latino)\b/i, code: 'es', label: 'Spanish' },
  { pattern: /\b(french|français|francais)\b/i, code: 'fr', label: 'French' },
  { pattern: /\b(german|deutsch)\b/i, code: 'de', label: 'German' },
  { pattern: /\b(italian|italiano)\b/i, code: 'it', label: 'Italian' },
  { pattern: /\b(portuguese|português|portugues)\b/i, code: 'pt', label: 'Portuguese' },
  { pattern: /\b(korean|한국어)\b/i, code: 'ko', label: 'Korean' },
  { pattern: /\b(chinese|mandarin|cantonese|中文)\b/i, code: 'zh', label: 'Chinese' },
  { pattern: /\b(russian|русский)\b/i, code: 'ru', label: 'Russian' },
];

export function normalizeLanguage(
  rawLang?: string | null,
  trackTitle?: string | null
): { code: string; label: string } {
  const cleaned = (rawLang ?? '').trim().toLowerCase();
  if (cleaned && cleaned !== 'und' && cleaned !== 'unknown' && cleaned !== 'none') {
    const primary = cleaned.split(/[-_]/)[0];
    if (ISO_TO_LABEL[primary]) {
      return ISO_TO_LABEL[primary];
    }
    if (ISO_TO_LABEL[cleaned]) {
      return ISO_TO_LABEL[cleaned];
    }
  }

  const title = (trackTitle ?? '').trim();
  if (title) {
    for (const entry of NAME_TO_LANGUAGE) {
      if (entry.pattern.test(title)) {
        return { code: entry.code, label: entry.label };
      }
    }
  }

  if (cleaned && cleaned !== 'und' && cleaned !== 'unknown') {
    return {
      code: cleaned.split(/[-_]/)[0],
      label: cleaned.toUpperCase(),
    };
  }

  return { code: 'und', label: 'Unknown' };
}

export function classifyAudioRole(title?: string | null): AudioRole {
  const text = (title ?? '').toLowerCase();
  if (/\b(commentary|director|cast|staff|audio\s*commentary)\b/.test(text)) {
    return 'commentary';
  }
  if (/\b(descriptive|audio\s*description|ad\b|visually\s*impaired)\b/.test(text)) {
    return 'descriptive';
  }
  if (/\b(dub|dubbed|english\s*dub)\b/.test(text)) {
    return 'dub';
  }
  if (text.length > 0) {
    return 'main';
  }
  return 'unknown';
}

export function classifySubtitleRole(title?: string | null): SubtitleRole {
  const text = (title ?? '').toLowerCase();
  if (/\b(signs?\s*(&|and|\+|\/)\s*songs?|signs?\s*only|songs?\s*only|typeset)\b/.test(text)) {
    return 'signs';
  }
  if (/\b(forced)\b/.test(text)) {
    return 'forced';
  }
  if (/\b(sdh|cc|closed\s*caption|hearing\s*impaired|ho[h])\b/.test(text)) {
    return 'sdh';
  }
  if (/\b(commentary)\b/.test(text)) {
    return 'commentary';
  }
  if (/\b(full|dialogue|dialog|default|honorifics|main|subtitles?)\b/.test(text)) {
    return 'dialogue';
  }
  return 'dialogue';
}

export function subtitleRoleLabel(role: SubtitleRole): string {
  switch (role) {
    case 'dialogue':
      return 'Full Dialogue';
    case 'signs':
      return 'Signs & Songs';
    case 'sdh':
      return 'SDH';
    case 'forced':
      return 'Forced';
    case 'commentary':
      return 'Commentary';
    default:
      return '';
  }
}

export function audioRoleLabel(role: AudioRole): string {
  switch (role) {
    case 'dub':
      return 'Dub';
    case 'commentary':
      return 'Commentary';
    case 'descriptive':
      return 'Audio Description';
    default:
      return '';
  }
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatPreciseTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const mins = Math.floor(seconds / 60);
  const rem = seconds - mins * 60;
  const hrs = Math.floor(mins / 60);
  const m = mins % 60;
  if (hrs > 0) {
    return `${hrs}:${String(m).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`;
  }
  return `${m}:${rem.toFixed(1).padStart(4, '0')}`;
}

export function formatSignedMs(ms: number): string {
  const rounded = Math.round(ms);
  if (rounded === 0) return '0 ms';
  return rounded > 0 ? `+${rounded} ms` : `${rounded} ms`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatChannelLayout(channels: number): string {
  if (channels <= 1) return 'Mono';
  if (channels === 2) return 'Stereo';
  if (channels === 6) return '5.1';
  if (channels === 8) return '7.1';
  return `${channels}ch`;
}

export function formatContainerLabel(
  rawFormat?: string | null,
  fileName?: string | null
): string {
  const ext = (fileName ?? '').split('.').pop()?.toLowerCase() ?? '';
  const raw = (rawFormat ?? '').toLowerCase();
  if (raw.includes('matroska')) {
    return ext === 'webm' ? 'WebM' : 'MKV';
  }
  if (raw.includes('mp4') || raw.includes('mov,')) {
    if (ext === 'mov') return 'MOV';
    if (ext === 'm4v') return 'M4V';
    return 'MP4';
  }
  if (raw.includes('webm')) return 'WebM';
  if (raw.includes('mpegts')) return 'MPEG-TS';
  if (raw.includes('avi')) return 'AVI';
  if (raw.includes('ogg')) return 'OGM';
  if (ext) return ext.toUpperCase();
  return raw ? raw.toUpperCase() : 'Video';
}

/**
 * Formats live playback diagnostics into a clean plain-text report suitable for one-click clipboard copy.
 */
export function formatPlaybackDiagnosticsReport(diagnostics: PlaybackDiagnostics): string {
  const lines = [
    'Heavenly Player Playback Diagnostics',
    `File: ${diagnostics.fileName || 'No file open'}`,
    `Size: ${diagnostics.fileSizeBytes ? formatFileSize(diagnostics.fileSizeBytes) : '—'}`,
    `Container / Engine: ${diagnostics.container} · ${diagnostics.engine === 'movi' ? 'MoviPlayer 0.4.1' : 'Native HTMLVideo'}`,
    `Video Codec: ${diagnostics.videoCodec}`,
    `Video Decoder: ${diagnostics.videoDecoder}`,
    `Resolution: ${diagnostics.resolution}`,
    `Frame Rate: Measured ${diagnostics.measuredFps ?? '—'} fps · Source ${diagnostics.sourceFps ?? '—'} fps · Display ${diagnostics.displayHz ?? '—'} Hz`,
    `Frames: Presented ${diagnostics.framesPresented} · Dropped ${diagnostics.framesDropped}`,
    `Audio: ${diagnostics.audioCodec} · ${diagnostics.audioChannels || 0}ch · ${diagnostics.audioSampleRate ? `${Math.round(diagnostics.audioSampleRate / 1000)} kHz` : '—'} · EQ ${diagnostics.audioGraphStatus}`,
    `Subtitle Engine: ${diagnostics.subtitleRenderMode}`,
    `Embedded Fonts: ${diagnostics.embeddedFonts.length > 0 ? diagnostics.embeddedFonts.join(', ') : 'None detected'}`,
    `Anime4K WebGL2: ${diagnostics.anime4kStatus}${diagnostics.anime4kNote ? ` — ${diagnostics.anime4kNote}` : ''}`,
    `Playback Rate: ${diagnostics.actualPlaybackRate ?? 1}× (engine max ${diagnostics.maxPlaybackRate ?? 4}×)`,
    `Chapters: ${diagnostics.chapterCount && diagnostics.chapterCount > 0 ? `${diagnostics.chapterCount} detected` : 'None detected'}`,
  ];
  if (diagnostics.lastError) {
    lines.push(`Last Error: ${diagnostics.lastError}`);
  }
  return lines.join('\n');
}

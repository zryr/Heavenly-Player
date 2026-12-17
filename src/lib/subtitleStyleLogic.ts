import type {
  SubtitleAppearanceSettings,
  SubtitleBackgroundStyle,
  SubtitleVerticalPosition,
  TranscriptCue,
} from '../types/player';

export const MIN_SUBTITLE_FONT_SCALE_PCT = 75;
export const MAX_SUBTITLE_FONT_SCALE_PCT = 160;
export const SUBTITLE_FONT_SCALE_STEP_PCT = 5;

/**
 * Calibrated CSS fade durations for the basic text subtitle overlay.
 * Kept short and crisp so rapid anime dialogue never lags behind audio.
 */
export const SUBTITLE_FADE_IN_MS = 140;
export const SUBTITLE_FADE_OUT_MS = 135;

export type BasicSubtitleFadePhase = 'hidden' | 'visible' | 'exiting';

export interface BasicSubtitleFadeSnapshot {
  phase: BasicSubtitleFadePhase;
  renderedCues: TranscriptCue[];
  contextKey: string;
}

export const EMPTY_SUBTITLE_FADE_SNAPSHOT: BasicSubtitleFadeSnapshot = {
  phase: 'hidden',
  renderedCues: [],
  contextKey: '',
};

export const DEFAULT_SUBTITLE_APPEARANCE: SubtitleAppearanceSettings = {
  fontScalePct: 100,
  backgroundStyle: 'translucent',
  position: 'standard',
};

const VALID_BACKGROUNDS = new Set<SubtitleBackgroundStyle>(['translucent', 'solid', 'outline']);
const VALID_POSITIONS = new Set<SubtitleVerticalPosition>(['low', 'standard', 'raised']);

export function clampSubtitleFontScalePct(raw: unknown): number {
  const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : 100;
  const clamped = Math.max(
    MIN_SUBTITLE_FONT_SCALE_PCT,
    Math.min(MAX_SUBTITLE_FONT_SCALE_PCT, num)
  );
  return Math.round(clamped / SUBTITLE_FONT_SCALE_STEP_PCT) * SUBTITLE_FONT_SCALE_STEP_PCT;
}

export function normalizeSubtitleBackgroundStyle(raw: unknown): SubtitleBackgroundStyle {
  return VALID_BACKGROUNDS.has(raw as SubtitleBackgroundStyle)
    ? (raw as SubtitleBackgroundStyle)
    : DEFAULT_SUBTITLE_APPEARANCE.backgroundStyle;
}

export function normalizeSubtitleVerticalPosition(raw: unknown): SubtitleVerticalPosition {
  return VALID_POSITIONS.has(raw as SubtitleVerticalPosition)
    ? (raw as SubtitleVerticalPosition)
    : DEFAULT_SUBTITLE_APPEARANCE.position;
}

export function normalizeSubtitleAppearance(
  raw?: Partial<SubtitleAppearanceSettings> | null
): SubtitleAppearanceSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SUBTITLE_APPEARANCE };
  }
  return {
    fontScalePct: clampSubtitleFontScalePct(raw.fontScalePct),
    backgroundStyle: normalizeSubtitleBackgroundStyle(raw.backgroundStyle),
    position: normalizeSubtitleVerticalPosition(raw.position),
  };
}

export function isDefaultSubtitleAppearance(appearance: SubtitleAppearanceSettings): boolean {
  return (
    appearance.fontScalePct === DEFAULT_SUBTITLE_APPEARANCE.fontScalePct &&
    appearance.backgroundStyle === DEFAULT_SUBTITLE_APPEARANCE.backgroundStyle &&
    appearance.position === DEFAULT_SUBTITLE_APPEARANCE.position
  );
}

/**
 * Computes responsive font size (CSS clamp) and legibility styling for the
 * basic text subtitle overlay (SRT / VTT / plain-text fallback).
 */
export function computeSubtitleOverlayStyle(appearance: SubtitleAppearanceSettings): {
  boxClassName: string;
  textStyle: { fontSize: string; textShadow?: string };
} {
  const scale = clampSubtitleFontScalePct(appearance.fontScalePct) / 100;
  const minPx = Math.round(14 * scale * 10) / 10;
  const vwFactor = Math.round(1.9 * scale * 100) / 100;
  const maxPx = Math.round(24 * scale * 10) / 10;
  const fontSize = `clamp(${minPx}px, ${vwFactor}vw, ${maxPx}px)`;

  switch (appearance.backgroundStyle) {
    case 'solid':
      return {
        boxClassName: 'inline-block rounded-lg bg-[#030712]/94 px-4 py-1.5 shadow-lg',
        textStyle: {
          fontSize,
          textShadow: '0 1px 2px rgba(0,0,0,0.8)',
        },
      };
    case 'outline':
      return {
        boxClassName: 'inline-block px-2 py-0.5',
        textStyle: {
          fontSize,
          textShadow:
            '0 2px 5px rgba(0,0,0,0.96), 0 0 2px rgba(0,0,0,0.98), -1.5px -1.5px 0 rgba(0,0,0,0.95), 1.5px -1.5px 0 rgba(0,0,0,0.95), -1.5px 1.5px 0 rgba(0,0,0,0.95), 1.5px 1.5px 0 rgba(0,0,0,0.95)',
        },
      };
    case 'translucent':
    default:
      return {
        boxClassName: 'inline-block rounded-lg bg-black/72 px-4 py-1.5 backdrop-blur-xs',
        textStyle: {
          fontSize,
        },
      };
  }
}

/**
 * Computes vertical bottom offset classes for the basic text subtitle overlay.
 * Always clears the transport bar cleanly when controls are visible.
 */
export function computeSubtitleBottomClass(
  position: SubtitleVerticalPosition,
  controlsVisible: boolean
): string {
  if (controlsVisible) {
    switch (position) {
      case 'low':
        return 'bottom-24 sm:bottom-20';
      case 'raised':
        return 'bottom-36 sm:bottom-32';
      case 'standard':
      default:
        return 'bottom-28 sm:bottom-24';
    }
  }
  switch (position) {
    case 'low':
      return 'bottom-4 sm:bottom-5';
    case 'raised':
      return 'bottom-16 sm:bottom-20';
    case 'standard':
    default:
      return 'bottom-8 sm:bottom-10';
  }
}

/**
 * Produces a stable comparison key for the active caption set so identical
 * cue ticks do not trigger redundant state updates.
 */
export function getSubtitleCueSignature(cues: readonly TranscriptCue[]): string {
  if (cues.length === 0) return '';
  return cues.map((cue) => `${cue.id}\u001f${cue.text}`).join('\u001e');
}

/**
 * Pure state machine governing fade-in / fade-out retention for the basic text
 * subtitle overlay:
 * - Immediately clears without ghosting when disabled or when file/track context changes.
 * - Retains the last visible cues during `'exiting'` so the CSS opacity fade-out completes.
 * - Interrupts an active fade-out immediately when a new cue arrives.
 */
export function transitionBasicSubtitleFadeState(
  prev: BasicSubtitleFadeSnapshot,
  input: {
    enabled: boolean;
    contextKey: string;
    activeCues: TranscriptCue[];
  }
): BasicSubtitleFadeSnapshot {
  if (!input.enabled) {
    if (prev.phase === 'hidden' && prev.renderedCues.length === 0 && prev.contextKey === '') {
      return prev;
    }
    return EMPTY_SUBTITLE_FADE_SNAPSHOT;
  }

  const contextChanged = prev.contextKey !== '' && prev.contextKey !== input.contextKey;

  if (input.activeCues.length > 0) {
    const sameContext = prev.contextKey === input.contextKey;
    if (
      sameContext &&
      prev.phase === 'visible' &&
      getSubtitleCueSignature(prev.renderedCues) === getSubtitleCueSignature(input.activeCues)
    ) {
      return prev;
    }
    return {
      phase: 'visible',
      renderedCues: input.activeCues,
      contextKey: input.contextKey,
    };
  }

  // No active cues right now
  if (contextChanged || prev.renderedCues.length === 0) {
    if (prev.phase === 'hidden' && prev.renderedCues.length === 0 && prev.contextKey === input.contextKey) {
      return prev;
    }
    return {
      phase: 'hidden',
      renderedCues: [],
      contextKey: input.contextKey,
    };
  }

  if (prev.phase === 'exiting') {
    return prev;
  }

  return {
    phase: 'exiting',
    renderedCues: prev.renderedCues,
    contextKey: input.contextKey,
  };
}

/**
 * Clears retained cues once the CSS fade-out transition finishes (or fallback timer fires).
 */
export function completeBasicSubtitleFadeOut(
  prev: BasicSubtitleFadeSnapshot
): BasicSubtitleFadeSnapshot {
  if (prev.phase !== 'exiting') return prev;
  return {
    phase: 'hidden',
    renderedCues: [],
    contextKey: prev.contextKey,
  };
}


/** Modify dialogue events only. Never rewrite a shared style or move the libass canvas. */
export function styleAssDialogue(script: string, appearance: SubtitleAppearanceSettings): string {
  const { position, fontScalePct } = normalizeSubtitleAppearance(appearance);
  if (position === 'standard' && fontScalePct === 100) return script;
  const height = Number(script.match(/^PlayResY:\s*(\d+)/im)?.[1]) || 288;
  const styles = new Map<string, { size: number; margin: number }>();
  let section = '';
  let fields: string[] = [];
  return script.replace(/[^\r\n]+/g, line => {
    const heading = line.trim().match(/^\[(.+)\]$/);
    if (heading) {
      section = heading[1].toLowerCase();
      fields = [];
      return line;
    }
    const match = line.match(/^(\s*(format|style|dialogue):\s*)(.*)$/i);
    if (!match) return line;
    const kind = match[2].toLowerCase();
    const values = match[3].split(',');
    if (kind === 'format') {
      fields = values.map(v => v.trim().toLowerCase());
      return line;
    }
    const get = (name: string) => values[fields.indexOf(name)]?.trim() ?? '';
    if (kind === 'style' && /^v4\+? styles$/.test(section)) {
      const name = get('name').toLowerCase();
      if (Number(get('alignment')) === 2 && Number(get('fontsize')) > 0) {
        styles.set(name, { size: Number(get('fontsize')), margin: Number(get('marginv')) || 0 });
      }
      return line;
    }
    if (section !== 'events' || kind !== 'dialogue' || fields.at(-1) !== 'text' ||
        values.length < fields.length || !fields.includes('marginv') || get('effect')) return line;
    const name = get('style').toLowerCase().replace(/^\*/, '');
    const style = styles.get(name);
    const textIndex = fields.length - 1;
    const text = values.slice(textIndex).join(',');
    if (!style || /sign|title|on.?screen|typeset|song|kara|lyric|credit|logo|caption|insert|effect|(?:^|\W)(?:op|ed|fx|ts)(?:$|\W)/i.test(name + ' ' + get('name'))) return line;
    // Leave positioned, animated, drawn, karaoke and re-aligned typesetting alone.
    if (/\{[^}]*\\(?:pos|move|org|i?clip|an?\d|p\d|[kf]?[kK]|t\(|fr[xyz]?[-\d]|r)/i.test(text)) return line;
    if (position !== 'standard') {
      const margin = Number(get('marginv')) || style.margin;
      const offset = position === 'raised' ? 0.075 : -0.035;
      values[fields.indexOf('marginv')] = String(Math.max(1, Math.round(margin + height * offset)));
    }
    if (fontScalePct !== 100) {
      const scaled = (size: number) => Math.max(1, Math.round(size * fontScalePct / 100));
      const adjusted = text.replace(/\{[^}]*\}/g, block =>
        block.replace(/\\fs(\d+(?:\.\d+)?)/gi, (_, n) => '\\fs' + scaled(Number(n))));
      values.splice(textIndex, values.length, '{\\fs' + scaled(style.size) + '}' + adjusted);
    }
    return match[1] + values.join(',');
  });
}

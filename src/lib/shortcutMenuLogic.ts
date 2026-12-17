import type { ShortcutActionId, ShortcutMap } from '../types/player';
import {
  formatBindingLabel,
  SHORTCUT_DEFINITIONS,
  type ShortcutDefinition,
} from './shortcuts';
import { parseBindingKeycaps } from './shortcutOverlayLogic';

export type ShortcutCategoryFilter = 'All' | ShortcutDefinition['category'];

export const SHORTCUT_CATEGORIES_ORDER: ShortcutDefinition['category'][] = [
  'Playback',
  'Navigation',
  'Tracks & Video',
  'School Mode',
];

export const SHORTCUT_FILTER_TABS: ShortcutCategoryFilter[] = [
  'All',
  ...SHORTCUT_CATEGORIES_ORDER,
];

export interface ShortcutMenuEntry {
  id: ShortcutActionId;
  label: string;
  category: ShortcutDefinition['category'];
  binding: string;
  defaultBinding: string;
  bindingLabel: string;
  defaultBindingLabel: string;
  keycaps: string[];
  isCustomized: boolean;
  isUnbound: boolean;
  schoolModeOnly: boolean;
  isGated: boolean;
  allowRepeat: boolean;
}

export interface ShortcutMenuGroup {
  category: ShortcutDefinition['category'];
  entries: ShortcutMenuEntry[];
}

export interface ShortcutHighlightSegment {
  text: string;
  matched: boolean;
}

export interface ShortcutFallbackCategory {
  category: ShortcutDefinition['category'];
  count: number;
}

/**
 * Natural user keywords/synonyms per shortcut action so live text filtering matches
 * intuitive terms (e.g. "screenshot", "captions", "rewind", "spacebar", "boss").
 */
const SHORTCUT_SEARCH_KEYWORDS: Partial<Record<ShortcutActionId, string>> = {
  playPause: 'resume toggle playback spacebar',
  playPauseAlt: 'resume toggle playback miruro',
  seekBackShort: 'rewind skip jump scrub backward arrow left',
  seekForwardShort: 'skip jump scrub forward arrow right',
  seekBackLong: 'rewind skip jump scrub backward 10s',
  seekForwardLong: 'skip jump scrub forward 10s',
  volumeUp: 'sound audio louder arrow up',
  volumeDown: 'sound audio quieter arrow down',
  mute: 'silence sound audio quiet',
  speedDown: 'rate tempo slower playback bracket',
  speedUp: 'rate tempo faster playback bracket',
  fullscreen: 'maximize screen expand cinema',
  toggleSubtitles: 'captions cc subs text',
  openAudioMenu: 'tracks language dub sound',
  toggleZoom: 'aspect crop fit fill letterbox scale',
  toggleFps: 'stats telemetry performance frames',
  toggleTranscript: 'captions dialogue lines search',
  addBookmark: 'timestamp pin note mark save moment',
  prevBookmark: 'timestamp pin jump backward previous saved moment bracket',
  nextBookmark: 'timestamp pin jump forward next saved moment bracket',
  goToTime: 'jump seek time timestamp goto position percent',
  frameStepBack: 'single frame step backward comma',
  frameStepForward: 'single frame step forward period',
  prevChapter: 'intro opening section pageup',
  nextChapter: 'outro ending section pagedown',
  prevEpisode: 'playlist queue series previous file',
  nextEpisode: 'playlist queue series next file',
  captureFrame: 'screenshot snapshot image photo export',
  abLoop: 'repeat segment section clip loop',
  toggleLock: 'touchscreen lock controls screen',
  openShortcutsOverlay: 'help keys bindings hotkeys question',
  panic: 'boss hide tab stealth escape redirect',
};

const KEYCAP_ALIASES: Record<string, string[]> = {
  '←': ['left', 'arrow', 'arrowleft'],
  '→': ['right', 'arrow', 'arrowright'],
  '↑': ['up', 'arrow', 'arrowup'],
  '↓': ['down', 'arrow', 'arrowdown'],
  space: ['spacebar'],
  '/': ['slash', '?'],
  ',': ['comma'],
  '.': ['period', 'dot'],
  '[': ['bracket', 'bracketleft'],
  ']': ['bracket', 'bracketright'],
  '`': ['backquote', 'tilde', 'grave'],
  pgup: ['pageup', 'page'],
  pgdn: ['pagedown', 'page'],
};

/**
 * Dynamically builds the live shortcut directory from `SHORTCUT_DEFINITIONS`
 * merged with the user's customized `prefs.shortcuts` map.
 */
export function buildShortcutMenuEntries(
  shortcuts: ShortcutMap,
  options: { schoolModeEnabled: boolean; panicShortcutEnabled: boolean }
): ShortcutMenuEntry[] {
  return SHORTCUT_DEFINITIONS.map((def) => {
    const raw = shortcuts[def.id];
    const binding = typeof raw === 'string' ? raw : def.defaultKey;
    const isCustomized = binding !== def.defaultKey;
    const isUnbound = binding.trim().length === 0;
    const isGated = Boolean(
      def.schoolModeOnly && (!options.schoolModeEnabled || !options.panicShortcutEnabled)
    );

    return {
      id: def.id,
      label: def.label,
      category: def.category,
      binding,
      defaultBinding: def.defaultKey,
      bindingLabel: formatBindingLabel(binding),
      defaultBindingLabel: formatBindingLabel(def.defaultKey),
      keycaps: parseBindingKeycaps(binding),
      isCustomized,
      isUnbound,
      schoolModeOnly: Boolean(def.schoolModeOnly),
      isGated,
      allowRepeat: Boolean(def.allowRepeat),
    };
  });
}

const MODIFIER_TOKENS = new Set(['shift', 'ctrl', 'control', 'alt', 'meta', 'cmd', 'command']);

function tokenizeShortcutQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .replace(/\+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Multi-token search across action labels, categories, natural synonyms, live formatted
 * keybindings, keycap symbols/aliases, and status keywords ("custom", "edited", "unbound").
 * Handles modifier+key queries (e.g. "shift k", "shift+k", "ctrl+f") accurately
 * without false matches against raw `KeyF` codes or unrelated words.
 */
export function filterShortcutMenuEntries(
  entries: ShortcutMenuEntry[],
  query: string,
  category: ShortcutCategoryFilter = 'All'
): ShortcutMenuEntry[] {
  const tokens = tokenizeShortcutQuery(query);
  const hasModifierToken = tokens.some((t) => MODIFIER_TOKENS.has(t));

  return entries.filter((entry) => {
    if (category !== 'All' && entry.category !== category) {
      return false;
    }
    if (tokens.length === 0) return true;

    const lowerKeycaps = entry.keycaps.map((k) => k.toLowerCase());
    if (entry.binding === 'Shift+Slash') {
      lowerKeycaps.push('?');
    }

    const keycapAliasWords: string[] = [];
    for (const cap of lowerKeycaps) {
      const aliases = KEYCAP_ALIASES[cap];
      if (aliases) keycapAliasWords.push(...aliases);
    }

    const labelWords = `${entry.label} ${entry.category}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);

    const searchableText = [
      entry.label,
      entry.category,
      entry.bindingLabel,
      lowerKeycaps.join(' '),
      keycapAliasWords.join(' '),
      SHORTCUT_SEARCH_KEYWORDS[entry.id] ?? '',
      entry.isCustomized ? 'custom edited remapped modified' : 'default',
      entry.isUnbound ? 'unbound unassigned none' : '',
    ]
      .join(' ')
      .toLowerCase();

    return tokens.every((tok) => {
      // Exact keycap hit always matches
      if (lowerKeycaps.includes(tok)) return true;

      // Modifier aliases (control -> ctrl, cmd/command -> meta)
      if (tok === 'control' && lowerKeycaps.includes('ctrl')) return true;
      if ((tok === 'cmd' || tok === 'command') && lowerKeycaps.includes('meta')) return true;

      // Single-character tokens: when paired with a modifier (e.g. "shift k"), require exact keycap match;
      // when typed standalone (e.g. first letter "s"), match word prefixes in label/category or keycaps.
      if (tok.length === 1) {
        if (hasModifierToken) return false;
        return labelWords.some((w) => w.startsWith(tok));
      }

      return searchableText.includes(tok);
    });
  });
}

/**
 * Computes live match counts across `All` and every category tab for the active search query.
 */
export function getShortcutCategoryCounts(
  entries: ShortcutMenuEntry[],
  query: string
): Record<ShortcutCategoryFilter, number> {
  const matchedAll = filterShortcutMenuEntries(entries, query, 'All');
  const counts: Record<ShortcutCategoryFilter, number> = {
    All: matchedAll.length,
    Playback: 0,
    Navigation: 0,
    'Tracks & Video': 0,
    'School Mode': 0,
  };
  for (const entry of matchedAll) {
    counts[entry.category] += 1;
  }
  return counts;
}

/**
 * When a user searches within a specific category tab that has 0 matches, surfaces
 * other categories that DO have matches so the UI can offer instant 1-click jumps.
 */
export function findFallbackCategoryMatches(
  entries: ShortcutMenuEntry[],
  query: string,
  activeCategory: ShortcutCategoryFilter
): ShortcutFallbackCategory[] {
  if (activeCategory === 'All' || !query.trim()) return [];
  const counts = getShortcutCategoryCounts(entries, query);
  if (counts[activeCategory] > 0) return [];

  const fallbacks: ShortcutFallbackCategory[] = [];
  for (const cat of SHORTCUT_CATEGORIES_ORDER) {
    if (cat !== activeCategory && counts[cat] > 0) {
      fallbacks.push({ category: cat, count: counts[cat] });
    }
  }
  return fallbacks;
}

/**
 * WAI-ARIA `tablist` keyboard navigation helper for instant category tab switching.
 */
export function resolveNextShortcutCategoryTab(
  current: ShortcutCategoryFilter,
  key: string
): ShortcutCategoryFilter | null {
  const idx = SHORTCUT_FILTER_TABS.indexOf(current);
  if (idx < 0) return null;
  if (key === 'ArrowRight') {
    return SHORTCUT_FILTER_TABS[(idx + 1) % SHORTCUT_FILTER_TABS.length];
  }
  if (key === 'ArrowLeft') {
    return SHORTCUT_FILTER_TABS[
      (idx - 1 + SHORTCUT_FILTER_TABS.length) % SHORTCUT_FILTER_TABS.length
    ];
  }
  if (key === 'Home') return SHORTCUT_FILTER_TABS[0];
  if (key === 'End') return SHORTCUT_FILTER_TABS[SHORTCUT_FILTER_TABS.length - 1];
  return null;
}

/**
 * Splits a label into highlighted / plain text segments for live search feedback.
 * Safe for React rendering (no HTML strings).
 */
export function splitShortcutMatchSegments(
  text: string,
  query: string
): ShortcutHighlightSegment[] {
  const tokens = tokenizeShortcutQuery(query).filter((t) => t.length >= 2);
  if (!text || tokens.length === 0) {
    return [{ text, matched: false }];
  }

  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  for (const tok of tokens) {
    let start = 0;
    while (start < lower.length) {
      const hit = lower.indexOf(tok, start);
      if (hit < 0) break;
      ranges.push([hit, hit + tok.length]);
      start = hit + tok.length;
    }
  }

  if (ranges.length === 0) {
    return [{ text, matched: false }];
  }

  // Merge overlapping/adjacent match ranges
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  const segments: ShortcutHighlightSegment[] = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s > cursor) {
      segments.push({ text: text.slice(cursor, s), matched: false });
    }
    segments.push({ text: text.slice(s, e), matched: true });
    cursor = e;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matched: false });
  }
  return segments;
}

/**
 * Checks whether a rendered keycap directly matches any token in the live filter query.
 */
export function isShortcutKeycapMatched(cap: string, query: string): boolean {
  const tokens = tokenizeShortcutQuery(query);
  if (tokens.length === 0) return false;
  const lower = cap.toLowerCase();
  const aliases = KEYCAP_ALIASES[lower] ?? [];
  return tokens.some((tok) => {
    if (tok === lower) return true;
    if (tok === 'control' && lower === 'ctrl') return true;
    if ((tok === 'cmd' || tok === 'command') && lower === 'meta') return true;
    if (aliases.includes(tok)) return true;
    return false;
  });
}

/**
 * Groups filtered shortcut entries into canonical display sections, omitting empty sections.
 */
export function groupShortcutMenuEntries(entries: ShortcutMenuEntry[]): ShortcutMenuGroup[] {
  const groups: ShortcutMenuGroup[] = [];
  for (const category of SHORTCUT_CATEGORIES_ORDER) {
    const bucket = entries.filter((e) => e.category === category);
    if (bucket.length > 0) {
      groups.push({ category, entries: bucket });
    }
  }
  return groups;
}

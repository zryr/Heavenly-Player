import type { ShortcutActionId, ShortcutMap } from '../types/player';

export interface ShortcutDefinition {
  id: ShortcutActionId;
  label: string;
  category: 'Playback' | 'Navigation' | 'Tracks & Video' | 'School Mode';
  defaultKey: string;
  allowRepeat?: boolean;
  schoolModeOnly?: boolean;
}

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  { id: 'playPause', label: 'Play / Pause', category: 'Playback', defaultKey: 'Space' },
  { id: 'playPauseAlt', label: 'Play / Pause (Miruro)', category: 'Playback', defaultKey: 'KeyK' },
  { id: 'seekBackShort', label: 'Seek back 5s', category: 'Navigation', defaultKey: 'ArrowLeft', allowRepeat: true },
  { id: 'seekForwardShort', label: 'Seek forward 5s', category: 'Navigation', defaultKey: 'ArrowRight', allowRepeat: true },
  { id: 'seekBackLong', label: 'Seek back 10s (Miruro)', category: 'Navigation', defaultKey: 'KeyJ', allowRepeat: true },
  { id: 'seekForwardLong', label: 'Seek forward 10s (Miruro)', category: 'Navigation', defaultKey: 'KeyL', allowRepeat: true },
  { id: 'volumeUp', label: 'Volume up', category: 'Playback', defaultKey: 'ArrowUp', allowRepeat: true },
  { id: 'volumeDown', label: 'Volume down', category: 'Playback', defaultKey: 'ArrowDown', allowRepeat: true },
  { id: 'mute', label: 'Mute / Unmute', category: 'Playback', defaultKey: 'KeyM' },
  { id: 'speedDown', label: 'Decrease playback speed', category: 'Playback', defaultKey: 'BracketLeft' },
  { id: 'speedUp', label: 'Increase playback speed', category: 'Playback', defaultKey: 'BracketRight' },
  { id: 'fullscreen', label: 'Toggle Fullscreen', category: 'Tracks & Video', defaultKey: 'KeyF' },
  { id: 'toggleSubtitles', label: 'Toggle Subtitles', category: 'Tracks & Video', defaultKey: 'KeyC' },
  { id: 'openAudioMenu', label: 'Open Audio menu', category: 'Tracks & Video', defaultKey: 'KeyA' },
  { id: 'toggleZoom', label: 'Toggle Zoom framing', category: 'Tracks & Video', defaultKey: 'KeyZ' },
  { id: 'toggleFps', label: 'Toggle FPS overlay', category: 'Tracks & Video', defaultKey: 'Shift+KeyF' },
  { id: 'toggleTranscript', label: 'Toggle Subtitle Transcript', category: 'Tracks & Video', defaultKey: 'KeyT' },
  { id: 'addBookmark', label: 'Bookmark current timestamp', category: 'Navigation', defaultKey: 'KeyB' },
  { id: 'prevBookmark', label: 'Previous bookmark', category: 'Navigation', defaultKey: 'Shift+BracketLeft' },
  { id: 'nextBookmark', label: 'Next bookmark', category: 'Navigation', defaultKey: 'Shift+BracketRight' },
  { id: 'goToTime', label: 'Jump to exact timestamp', category: 'Navigation', defaultKey: 'KeyG' },
  { id: 'frameStepBack', label: 'Frame step back', category: 'Navigation', defaultKey: 'Comma', allowRepeat: true },
  { id: 'frameStepForward', label: 'Frame step forward', category: 'Navigation', defaultKey: 'Period', allowRepeat: true },
  { id: 'prevChapter', label: 'Previous chapter', category: 'Navigation', defaultKey: 'PageUp' },
  { id: 'nextChapter', label: 'Next chapter', category: 'Navigation', defaultKey: 'PageDown' },
  { id: 'prevEpisode', label: 'Previous episode', category: 'Navigation', defaultKey: 'Shift+KeyP' },
  { id: 'nextEpisode', label: 'Next episode', category: 'Navigation', defaultKey: 'Shift+KeyN' },
  { id: 'captureFrame', label: 'Save frame as PNG', category: 'Tracks & Video', defaultKey: 'Shift+KeyS' },
  { id: 'abLoop', label: 'Cycle A–B segment loop', category: 'Playback', defaultKey: 'KeyR' },
  { id: 'toggleLock', label: 'Lock / Unlock screen controls', category: 'Tracks & Video', defaultKey: 'Shift+KeyL' },
  { id: 'openShortcutsOverlay', label: 'Open Keyboard Shortcuts menu', category: 'Navigation', defaultKey: 'Shift+Slash' },
  { id: 'panic', label: 'Panic redirect', category: 'School Mode', defaultKey: 'Backquote', schoolModeOnly: true },
];

export function createDefaultShortcuts(): ShortcutMap {
  const map = {} as ShortcutMap;
  for (const def of SHORTCUT_DEFINITIONS) {
    map[def.id] = def.defaultKey;
  }
  return map;
}

/**
 * Merges persisted user shortcut overrides onto the current default shortcut map.
 * If a newly introduced default key is already claimed by a user's custom binding for
 * another action, leaves the new action unbound ('') instead of creating a silent collision.
 */
export function mergeSavedShortcuts(
  defaults: ShortcutMap,
  saved?: Partial<ShortcutMap> | null
): ShortcutMap {
  if (!saved) return { ...defaults };
  const merged: ShortcutMap = { ...defaults };
  const claimedBySaved = new Set<string>();

  for (const def of SHORTCUT_DEFINITIONS) {
    if (Object.prototype.hasOwnProperty.call(saved, def.id)) {
      const val = typeof saved[def.id] === 'string' ? (saved[def.id] as string) : '';
      merged[def.id] = val;
      if (val) claimedBySaved.add(val);
    }
  }

  for (const def of SHORTCUT_DEFINITIONS) {
    if (!Object.prototype.hasOwnProperty.call(saved, def.id)) {
      if (defaults[def.id] && claimedBySaved.has(defaults[def.id])) {
        merged[def.id] = '';
      }
    }
  }

  return merged;
}

/**
 * Serializes a KeyboardEvent into a normalized canonical binding string, e.g. `Shift+KeyF`, `Space`, `KeyJ`.
 */
export function eventToBinding(e: {
  code: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}): string | null {
  const ignoredCodes = new Set([
    'ShiftLeft',
    'ShiftRight',
    'ControlLeft',
    'ControlRight',
    'AltLeft',
    'AltRight',
    'MetaLeft',
    'MetaRight',
    'Escape',
    'Tab',
  ]);
  if (!e.code || ignoredCodes.has(e.code)) return null;

  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Meta');
  return [...mods, e.code].join('+');
}

export function formatBindingLabel(binding: string): string {
  if (!binding) return 'Unbound';
  return binding
    .split('+')
    .map((part) => {
      if (part.startsWith('Key')) return part.slice(3);
      if (part.startsWith('Digit')) return part.slice(5);
      if (part === 'Space') return 'Space';
      if (part === 'ArrowLeft') return '←';
      if (part === 'ArrowRight') return '→';
      if (part === 'ArrowUp') return '↑';
      if (part === 'ArrowDown') return '↓';
      if (part === 'BracketLeft') return '[';
      if (part === 'BracketRight') return ']';
      if (part === 'Backquote') return '`';
      if (part === 'Slash') return '/';
      if (part === 'Backslash') return '\\';
      if (part === 'Minus') return '−';
      if (part === 'Equal') return '=';
      if (part === 'Comma') return ',';
      if (part === 'Period') return '.';
      if (part === 'Semicolon') return ';';
      if (part === 'Quote') return "'";
      if (part === 'PageUp') return 'PgUp';
      if (part === 'PageDown') return 'PgDn';
      return part;
    })
    .join(' + ');
}

export interface ShortcutValidationResult {
  valid: boolean;
  reason?: string;
}

const NON_BINDABLE_CODES = new Set([
  'Tab',
  'Enter',
  'NumpadEnter',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'PrintScreen',
  'ContextMenu',
  'Escape',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
]);

const BROWSER_RESERVED_BINDINGS = new Set([
  'Ctrl+KeyW',
  'Ctrl+KeyT',
  'Ctrl+KeyN',
  'Ctrl+KeyR',
  'Ctrl+KeyQ',
  'Meta+KeyW',
  'Meta+KeyT',
  'Meta+KeyN',
  'Meta+KeyR',
  'Meta+KeyQ',
  'Alt+F4',
  'F5',
  'F12',
]);

/**
 * Validates a normalized shortcut binding before saving it in the remapper.
 * Rejects accessibility navigation keys, lock keys, bare modifiers, and browser-reserved combos.
 */
export function validateShortcutBinding(binding: string): ShortcutValidationResult {
  const trimmed = binding.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Press a valid key or modifier combination.' };
  }

  const parts = trimmed.split('+');
  const mainCode = parts[parts.length - 1];

  if (mainCode === 'Tab') {
    return {
      valid: false,
      reason: 'Tab is reserved for keyboard focus navigation — choose another key.',
    };
  }
  if (mainCode === 'Enter' || mainCode === 'NumpadEnter') {
    return {
      valid: false,
      reason: 'Enter is reserved for activating buttons — choose another key.',
    };
  }
  if (NON_BINDABLE_CODES.has(mainCode)) {
    return {
      valid: false,
      reason: `"${formatBindingLabel(mainCode)}" cannot be used as a shortcut key — choose another key.`,
    };
  }
  if (BROWSER_RESERVED_BINDINGS.has(trimmed)) {
    return {
      valid: false,
      reason: `"${formatBindingLabel(trimmed)}" is reserved by the browser — choose another key combination.`,
    };
  }

  return { valid: true };
}

/**
 * Finds all actions sharing the same key binding (excluding empty bindings).
 */
export function findShortcutConflicts(
  shortcuts: ShortcutMap,
  targetAction: ShortcutActionId,
  candidateBinding: string
): ShortcutActionId[] {
  if (!candidateBinding) return [];
  const conflicts: ShortcutActionId[] = [];
  for (const [actionId, existing] of Object.entries(shortcuts) as Array<
    [ShortcutActionId, string]
  >) {
    if (actionId !== targetAction && existing === candidateBinding) {
      conflicts.push(actionId);
    }
  }
  return conflicts;
}

/**
 * Rebinds `targetAction` to `candidateBinding` and either swaps its old binding onto
 * the first conflicting action or clears all conflicting actions cleanly.
 */
export function applyShortcutRebind(
  shortcuts: ShortcutMap,
  targetAction: ShortcutActionId,
  candidateBinding: string,
  resolution: 'swap' | 'clear-conflicts' = 'clear-conflicts'
): ShortcutMap {
  const next: ShortcutMap = { ...shortcuts };
  const prevTargetBinding = shortcuts[targetAction] ?? '';
  const conflicts = findShortcutConflicts(shortcuts, targetAction, candidateBinding);

  if (resolution === 'swap' && conflicts.length === 1) {
    next[conflicts[0]] = prevTargetBinding;
  } else {
    for (const conflictId of conflicts) {
      next[conflictId] = '';
    }
  }
  next[targetAction] = candidateBinding;
  return next;
}

export function matchShortcutAction(
  binding: string | null,
  shortcuts: ShortcutMap,
  options: { schoolModeEnabled: boolean; panicShortcutEnabled: boolean }
): ShortcutActionId | null {
  if (!binding) return null;
  for (const def of SHORTCUT_DEFINITIONS) {
    if (def.schoolModeOnly && (!options.schoolModeEnabled || !options.panicShortcutEnabled)) {
      continue;
    }
    if (shortcuts[def.id] === binding) {
      return def.id;
    }
  }
  return null;
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as HTMLElement;
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

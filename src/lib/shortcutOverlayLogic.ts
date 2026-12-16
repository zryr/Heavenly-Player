import type { ShortcutActionId } from '../types/player';
import { SHORTCUT_DEFINITIONS, type ShortcutDefinition } from './shortcuts';

export const SHORTCUT_OVERLAY_DURATION_MS = 1800;
export const SHORTCUT_REPEAT_WINDOW_MS = 1100;

export interface ShortcutFeedbackPayload {
  /** Monotonic sequence id that increments on every trigger (for animation / progress-bar reset). */
  sequence: number;
  actionId: ShortcutActionId;
  label: string;
  category: ShortcutDefinition['category'];
  binding: string;
  keycaps: string[];
  detail?: string;
  repeatCount: number;
  triggeredAt: number;
  durationMs: number;
}

/**
 * Splits a canonical shortcut binding string (e.g. "Shift+KeyF", "Ctrl+ArrowRight", "Space")
 * into crisp individual keycap labels suitable for tactile <kbd> badges.
 */
export function parseBindingKeycaps(binding: string): string[] {
  if (!binding || !binding.trim()) return [];
  return binding
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean)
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
      if (part === 'Minus') return '−';
      if (part === 'Equal') return '=';
      if (part === 'Comma') return ',';
      if (part === 'Period') return '.';
      if (part === 'Slash') return '/';
      if (part === 'Backslash') return '\\';
      if (part === 'Semicolon') return ';';
      if (part === 'Quote') return "'";
      if (part === 'PageUp') return 'PgUp';
      if (part === 'PageDown') return 'PgDn';
      return part;
    });
}

/**
 * Builds the next on-screen shortcut feedback toast state for a triggered shortcut.
 * Coalesces rapid repeated triggers of the same action within `SHORTCUT_REPEAT_WINDOW_MS`
 * into an incremented `repeatCount` so repeated seeks/volume steps feel fluid instead of noisy.
 */
export function createShortcutToastPayload(input: {
  actionId: ShortcutActionId;
  binding: string;
  detail?: string;
  previous: ShortcutFeedbackPayload | null;
  now?: number;
  durationMs?: number;
}): ShortcutFeedbackPayload {
  const now = input.now ?? Date.now();
  const durationMs = input.durationMs ?? SHORTCUT_OVERLAY_DURATION_MS;
  const def = SHORTCUT_DEFINITIONS.find((d) => d.id === input.actionId);

  const isRapidRepeat =
    input.previous !== null &&
    input.previous.actionId === input.actionId &&
    now - input.previous.triggeredAt <= SHORTCUT_REPEAT_WINDOW_MS;

  return {
    sequence: (input.previous?.sequence ?? 0) + 1,
    actionId: input.actionId,
    label: def?.label ?? input.actionId,
    category: def?.category ?? 'Playback',
    binding: input.binding,
    keycaps: parseBindingKeycaps(input.binding),
    detail: input.detail,
    repeatCount: isRapidRepeat ? (input.previous?.repeatCount ?? 1) + 1 : 1,
    triggeredAt: now,
    durationMs,
  };
}

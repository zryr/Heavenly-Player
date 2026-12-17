import type {
  Anime4KMode,
  Anime4KQuality,
  CustomVisualPreset,
  PersistentPreferences,
  VideoBookmark,
  VideoColorSettings,
} from '../types/player';
import {
  clampVolumeBoostPct,
  createDefaultEqSettings,
  normalizeLoudnessMode,
  normalizeSpeechBoost,
} from './audioLogic';
import { normalizeBookmarkTags } from './bookmarkLogic';
import { sanitizeBookmarkNote } from './bookmarkMarkdown';
import { normalizeEpisodesViewMode } from './episodePosterLogic';
import { createDefaultShortcuts, mergeSavedShortcuts } from './shortcuts';
import { createDefaultPreferences, VALID_SHADER_MODES, VALID_SHADER_QUALITIES } from './storage';
import { migrateAnimeLook } from './colorPresetLogic';
import { normalizeSubtitleAppearance } from './subtitleStyleLogic';

export const PROFILE_BACKUP_SCHEMA_VERSION = 1;
const MAX_PROFILE_BACKUP_BYTES = 5 * 1024 * 1024;

export interface PlayerProfileBackupPayload {
  schemaVersion: number;
  app: 'Heavenly Player';
  exportedAt: string;
  preferences: PersistentPreferences;
  bookmarks: Record<string, VideoBookmark[]>;
}

export interface ParsedProfileBackupSuccess {
  ok: true;
  preferences: PersistentPreferences;
  bookmarksByFile: Record<string, VideoBookmark[]>;
  customPresetsCount: number;
  bookmarksCount: number;
  reboundShortcutsCount: number;
}

export interface ParsedProfileBackupError {
  ok: false;
  error: string;
}

export type ParsedProfileBackupResult = ParsedProfileBackupSuccess | ParsedProfileBackupError;

function sanitizeBookmarksMapForExport(
  bookmarksByFile: Record<string, VideoBookmark[]>
): Record<string, VideoBookmark[]> {
  const out: Record<string, VideoBookmark[]> = {};
  for (const [fileId, items] of Object.entries(bookmarksByFile)) {
    if (!Array.isArray(items) || items.length === 0) continue;
    const cleaned = items
      .filter(
        (bm) =>
          bm &&
          typeof bm.id === 'string' &&
          typeof bm.timeSec === 'number' &&
          Number.isFinite(bm.timeSec)
      )
      .map((bm) => {
        const note = sanitizeBookmarkNote(bm.note);
        const tags = normalizeBookmarkTags(bm.tags);
        // Strip large inline frame thumbnails so profile backups stay lightweight & portable
        return {
          id: bm.id,
          fileId: typeof bm.fileId === 'string' && bm.fileId ? bm.fileId : fileId,
          fileName: typeof bm.fileName === 'string' ? bm.fileName : '',
          timeSec: Math.max(0, bm.timeSec),
          label:
            typeof bm.label === 'string' && bm.label.trim()
              ? bm.label.trim().slice(0, 64)
              : 'Bookmark',
          ...(note ? { note } : {}),
          ...(tags.length > 0 ? { tags } : {}),
          createdAt: typeof bm.createdAt === 'number' ? bm.createdAt : Date.now(),
        } satisfies VideoBookmark;
      });
    if (cleaned.length > 0) {
      out[fileId] = cleaned;
    }
  }
  return out;
}

/**
 * Serializes user preferences (video presets, shortcuts, gestures, subtitle styles, audio EQ,
 * school mode) and timestamp bookmarks into a portable JSON backup.
 * Explicitly excludes AniList/MAL OAuth access tokens and ephemeral resume frame buffers.
 */
export function exportPlayerProfileBackup(
  preferences: PersistentPreferences,
  bookmarksByFile: Record<string, VideoBookmark[]>,
  now: Date = new Date()
): string {
  const payload: PlayerProfileBackupPayload = {
    schemaVersion: PROFILE_BACKUP_SCHEMA_VERSION,
    app: 'Heavenly Player',
    exportedAt: now.toISOString(),
    preferences,
    bookmarks: sanitizeBookmarksMapForExport(bookmarksByFile),
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function buildProfileBackupFilename(now: Date = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `heavenly-player-profile-${yyyy}-${mm}-${dd}.json`;
}

function sanitizeCustomPresets(raw: unknown): CustomVisualPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomVisualPreset[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<CustomVisualPreset>;
    if (typeof p.id !== 'string' || !p.id || seen.has(p.id)) continue;
    if (typeof p.name !== 'string' || !p.name.trim()) continue;
    seen.add(p.id);
    const shaderMode: Anime4KMode = VALID_SHADER_MODES.has(p.shaderMode as Anime4KMode)
      ? (p.shaderMode as Anime4KMode)
      : 'off';
    const shaderQuality: Anime4KQuality = VALID_SHADER_QUALITIES.has(
      p.shaderQuality as Anime4KQuality
    )
      ? (p.shaderQuality as Anime4KQuality)
      : 'mid';
    const c = (p.color && typeof p.color === 'object' ? p.color : {}) as Partial<VideoColorSettings>;
    out.push({
      schemaVersion: 2,
      id: p.id,
      name: p.name.trim().slice(0, 32),
      shaderMode,
      shaderQuality,
      color: {
        brightness: typeof c.brightness === 'number' && Number.isFinite(c.brightness) ? c.brightness : 1,
        contrast: typeof c.contrast === 'number' && Number.isFinite(c.contrast) ? c.contrast : 1,
        saturation: typeof c.saturation === 'number' && Number.isFinite(c.saturation) ? c.saturation : 1,
        gamma: typeof c.gamma === 'number' && Number.isFinite(c.gamma) ? c.gamma : 1,
        warmth: typeof c.warmth === 'number' && Number.isFinite(c.warmth) ? c.warmth : 0,
        hue: typeof c.hue === 'number' && Number.isFinite(c.hue) ? c.hue : 0,
      },
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
    });
  }
  return out.slice(0, 24);
}

/**
 * Validates and normalizes an uploaded Heavenly Player JSON profile backup.
 * Safely merges partial/older schema fields onto current defaults without trusting untrusted fields.
 */
export function parsePlayerProfileBackup(rawText: string): ParsedProfileBackupResult {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: 'The selected backup file is empty.' };
  }
  if (rawText.length > MAX_PROFILE_BACKUP_BYTES) {
    return { ok: false, error: 'Backup file exceeds the 5 MB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Could not read backup JSON. Please choose a valid Heavenly Player backup file.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file does not contain a valid Heavenly Player profile object.' };
  }

  const obj = parsed as Partial<PlayerProfileBackupPayload>;
  if (!obj.preferences || typeof obj.preferences !== 'object' || Array.isArray(obj.preferences)) {
    return { ok: false, error: 'Backup file is missing a valid "preferences" section.' };
  }

  const defaults = createDefaultPreferences();
  const saved = obj.preferences as Partial<PersistentPreferences>;
  const savedVideo = (saved.video && typeof saved.video === 'object' ? saved.video : {}) as Partial<
    PersistentPreferences['video']
  >;
  const savedAudio = (saved.audio && typeof saved.audio === 'object' ? saved.audio : {}) as Partial<
    PersistentPreferences['audio']
  >;
  const savedSubs = (
    saved.subtitles && typeof saved.subtitles === 'object' ? saved.subtitles : {}
  ) as Partial<PersistentPreferences['subtitles']>;
  const savedGestures = (
    saved.gestures && typeof saved.gestures === 'object' ? saved.gestures : {}
  ) as Partial<PersistentPreferences['gestures']>;
  const savedSchool = (
    saved.schoolMode && typeof saved.schoolMode === 'object' ? saved.schoolMode : {}
  ) as Partial<PersistentPreferences['schoolMode']>;

  const normalizedEqDefaults = createDefaultEqSettings();
  const rawBands = savedAudio.eq?.bands;
  const safeBands: [number, number, number, number, number] =
    Array.isArray(rawBands) && rawBands.length === 5
      ? [
          Math.max(-12, Math.min(12, Number(rawBands[0]) || 0)),
          Math.max(-12, Math.min(12, Number(rawBands[1]) || 0)),
          Math.max(-12, Math.min(12, Number(rawBands[2]) || 0)),
          Math.max(-12, Math.min(12, Number(rawBands[3]) || 0)),
          Math.max(-12, Math.min(12, Number(rawBands[4]) || 0)),
        ]
      : normalizedEqDefaults.bands;

  const customPresets = sanitizeCustomPresets(savedVideo.customPresets);
  const mergedShortcuts = mergeSavedShortcuts(
    defaults.shortcuts,
    saved.shortcuts && typeof saved.shortcuts === 'object' ? saved.shortcuts : null
  );

  const mode = savedVideo.anime4kMode;
  const quality = savedVideo.anime4kQuality;
  const anime4kQuality = quality && VALID_SHADER_QUALITIES.has(quality) ? quality : 'mid';
  const normalizedPrefs: PersistentPreferences = {
    audio: {
      ...defaults.audio,
      ...savedAudio,
      showAudioVisualizer: savedAudio.showAudioVisualizer === true,
      volume:
        typeof savedAudio.volume === 'number' && Number.isFinite(savedAudio.volume)
          ? Math.max(0, Math.min(1, savedAudio.volume))
          : defaults.audio.volume,
      muted: typeof savedAudio.muted === 'boolean' ? savedAudio.muted : defaults.audio.muted,
      volumeBoostPct: clampVolumeBoostPct(
        savedAudio.volumeBoostPct ?? defaults.audio.volumeBoostPct
      ),
      speechBoost: normalizeSpeechBoost(savedAudio.speechBoost),
      loudnessMode: normalizeLoudnessMode(savedAudio.loudnessMode ?? defaults.audio.loudnessMode),
      eq: {
        ...normalizedEqDefaults,
        ...(savedAudio.eq ?? {}),
        bands: safeBands,
      },
    },
    subtitles: {
      ...defaults.subtitles,
      ...savedSubs,
      appearance: normalizeSubtitleAppearance(savedSubs.appearance),
    },
    video: {
      ...defaults.video,
      ...savedVideo,
      showMagnifierWidget: savedVideo.showMagnifierWidget === true,
      anime4kQuality,
      episodesViewMode: normalizeEpisodesViewMode(savedVideo.episodesViewMode),
      customPresets,
      ...migrateAnimeLook(
        { ...defaults.video.color, ...(savedVideo.color ?? {}) },
        mode && VALID_SHADER_MODES.has(mode) ? mode : 'off',
        anime4kQuality
      ),
    },
    gestures: {
      ...defaults.gestures,
      ...savedGestures,
    },
    shortcuts: mergedShortcuts,
    schoolMode: {
      ...defaults.schoolMode,
      ...savedSchool,
    },
  };

  const bookmarksByFile =
    obj.bookmarks && typeof obj.bookmarks === 'object' && !Array.isArray(obj.bookmarks)
      ? sanitizeBookmarksMapForExport(obj.bookmarks as Record<string, VideoBookmark[]>)
      : {};

  const bookmarksCount = Object.values(bookmarksByFile).reduce((acc, list) => acc + list.length, 0);
  const defaultShortcuts = createDefaultShortcuts();
  const reboundShortcutsCount = (
    Object.keys(defaultShortcuts) as Array<keyof typeof defaultShortcuts>
  ).filter((k) => mergedShortcuts[k] !== defaultShortcuts[k]).length;

  return {
    ok: true,
    preferences: normalizedPrefs,
    bookmarksByFile,
    customPresetsCount: customPresets.length,
    bookmarksCount,
    reboundShortcutsCount,
  };
}

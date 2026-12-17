import type {
  Anime4KMode,
  Anime4KQuality,
  AnimeProviderId,
  ConfirmedAnimeMatch,
  CustomVisualPreset,
  FileTrackingRecord,
  PersistentPreferences,
  ProviderConnectionConfig,
  RecentFolderRecord,
  ResumeRecord,
  VideoBookmark,
  VideoColorSettings,
} from '../types/player';
import {
  clampVolumeBoostPct,
  createDefaultEqSettings,
  normalizeLoudnessMode,
  normalizeSpeechBoost,
} from './audioLogic';
import { migrateAnimeLook, NEUTRAL_COLOR_VALUES } from './colorPresetLogic';
import { normalizeEpisodesViewMode } from './episodePosterLogic';
import { createDefaultGestureSettings } from './gestureLogic';
import { pruneResumeThumbnails } from './recentlyWatchedLogic';
import { createDefaultSchoolMode } from './schoolMode';
import { createDefaultShortcuts, mergeSavedShortcuts } from './shortcuts';
import {
  DEFAULT_SUBTITLE_APPEARANCE,
  normalizeSubtitleAppearance,
} from './subtitleStyleLogic';
import { normalizeBookmarkTags } from './bookmarkLogic';
import { sanitizeBookmarkNote } from './bookmarkMarkdown';

const PREFS_KEY = 'hp_prefs_v1';
const FILES_KEY = 'hp_files_v1';
const PROVIDERS_KEY = 'hp_providers_v1';
const RECENT_FOLDERS_KEY = 'hp_recent_folders_v1';

export const COLOR_PRESETS: Record<
  'neutral' | 'warm-cinema' | 'crisp-anime' | 'night-soft',
  Omit<VideoColorSettings, 'preset'>
> = {
  neutral: { ...NEUTRAL_COLOR_VALUES },
  'warm-cinema': { brightness: 0.98, contrast: 1.08, saturation: 1.04, gamma: 0.96, warmth: 10, hue: 0 },
  'crisp-anime': { brightness: 1.02, contrast: 1.1, saturation: 1.16, gamma: 1.05, warmth: -2, hue: 0 },
  'night-soft': { brightness: 0.88, contrast: 0.96, saturation: 0.92, gamma: 0.92, warmth: 14, hue: 0 },
};

export const VALID_SHADER_MODES = new Set<Anime4KMode>(['off', 'lite', 'A', 'B', 'C', 'A+A', 'B+B', 'C+A']);
export const VALID_SHADER_QUALITIES = new Set<Anime4KQuality>(['mid', 'high']);

function normalizeCustomPresets(raw: unknown): CustomVisualPreset[] {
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
    const shaderQuality: Anime4KQuality = VALID_SHADER_QUALITIES.has(p.shaderQuality as Anime4KQuality)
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
        brightness: typeof c.brightness === 'number' ? c.brightness : 1,
        contrast: typeof c.contrast === 'number' ? c.contrast : 1,
        saturation: typeof c.saturation === 'number' ? c.saturation : 1,
        gamma: typeof c.gamma === 'number' ? c.gamma : 1,
        warmth: typeof c.warmth === 'number' ? c.warmth : 0,
        hue: typeof c.hue === 'number' ? c.hue : 0,
      },
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
    });
  }
  return out.slice(0, 24);
}

export function createDefaultPreferences(): PersistentPreferences {
  return {
    audio: {
      preferredLanguage: null,
      volume: 1,
      muted: false,
      volumeBoostPct: 100,
      loudnessMode: 'off',
      speechBoost: 'off',
      eq: createDefaultEqSettings(),
      visualizerEnabled: true,
    },
    subtitles: {
      enabled: true,
      language: null,
      role: null,
      libassEnabled: true,
      suppressNextAutoPicker: false,
      appearance: { ...DEFAULT_SUBTITLE_APPEARANCE },
    },
    video: {
      fitMode: 'fit',
      zoomAmount: 1.18,
      rotationDeg: 0,
      color: {
        preset: 'neutral',
        ...NEUTRAL_COLOR_VALUES,
      },
      anime4kMode: 'off',
      anime4kQuality: 'mid',
      customPresets: [],
      fpsOverlay: false,
      magnifierWidgetVisible: true,
      magnifierStrength: 2.2,
      magnifierDiameter: 168,
      magnifierShowBorder: true,
      magnifierTouchMode: true,
      playbackRate: 1,
      showSkipCues: true,
      autoSkipIntroDetection: true,
      showBatteryOverlay: true,
      showShortcutOverlay: true,
      episodesViewMode: 'list',
      torrentBridgeUrl: '',
    },
    gestures: createDefaultGestureSettings(),
    shortcuts: createDefaultShortcuts(),
    schoolMode: createDefaultSchoolMode(),
  };
}

export interface PerFileStore {
  resume: Record<string, ResumeRecord>;
  subtitleOffsetsMs: Record<string, number>; // key: `${fileId}::${trackKey}`
  tracking: Record<string, FileTrackingRecord>;
  bookmarks: Record<string, VideoBookmark[]>; // key: fileId
  lastConfirmedAnime: ConfirmedAnimeMatch | null;
}

export function createDefaultPerFileStore(): PerFileStore {
  return {
    resume: {},
    subtitleOffsetsMs: {},
    tracking: {},
    bookmarks: {},
    lastConfirmedAnime: null,
  };
}

export function createDefaultProviders(): Record<AnimeProviderId, ProviderConnectionConfig> {
  return {
    anilist: {
      enabled: false,
      connected: false,
      clientId: '',
    },
    mal: {
      enabled: false,
      connected: false,
      clientId: '',
      connectorUrl: '',
    },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeReadJson<T>(key: string): Partial<T> | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isPlainObject(parsed) ? (parsed as Partial<T>) : null;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadPreferences(): PersistentPreferences {
  const defaults = createDefaultPreferences();
  const saved = safeReadJson<PersistentPreferences>(PREFS_KEY);
  if (!saved) return defaults;

  const savedAudio = isPlainObject(saved.audio)
    ? (saved.audio as Partial<PersistentPreferences['audio']>)
    : {};
  const savedEq = isPlainObject(savedAudio.eq)
    ? (savedAudio.eq as Partial<PersistentPreferences['audio']['eq']>)
    : {};
  const savedSubtitles = isPlainObject(saved.subtitles)
    ? (saved.subtitles as Partial<PersistentPreferences['subtitles']>)
    : {};
  const savedVideo = isPlainObject(saved.video)
    ? (saved.video as Partial<PersistentPreferences['video']>)
    : {};
  const savedColor = isPlainObject(savedVideo.color)
    ? (savedVideo.color as Partial<PersistentPreferences['video']['color']>)
    : {};
  const savedGestures = isPlainObject(saved.gestures)
    ? (saved.gestures as Partial<PersistentPreferences['gestures']>)
    : {};
  const savedSchoolMode = isPlainObject(saved.schoolMode)
    ? (saved.schoolMode as Partial<PersistentPreferences['schoolMode']>)
    : {};

  const rawShaderMode = savedVideo.anime4kMode;
  const normalizedShaderMode: Anime4KMode = VALID_SHADER_MODES.has(rawShaderMode as Anime4KMode)
    ? (rawShaderMode as Anime4KMode)
    : 'off';
  const normalizedShaderQuality: Anime4KQuality = VALID_SHADER_QUALITIES.has(
    savedVideo.anime4kQuality as Anime4KQuality
  )
    ? (savedVideo.anime4kQuality as Anime4KQuality)
    : 'mid';

  return {
    audio: {
      ...defaults.audio,
      ...savedAudio,
      volumeBoostPct: clampVolumeBoostPct(
        savedAudio.volumeBoostPct ?? defaults.audio.volumeBoostPct
      ),
      speechBoost: normalizeSpeechBoost(savedAudio.speechBoost),
      loudnessMode: normalizeLoudnessMode(
        savedAudio.loudnessMode ?? defaults.audio.loudnessMode
      ),
      eq: {
        ...defaults.audio.eq,
        ...savedEq,
      },
    },
    subtitles: {
      ...defaults.subtitles,
      ...savedSubtitles,
      appearance: normalizeSubtitleAppearance(savedSubtitles.appearance),
    },
    video: {
      ...defaults.video,
      ...savedVideo,
      magnifierWidgetVisible: savedVideo.magnifierWidgetVisible !== false,
      // Old versions defaulted touch dragging off because the settings switch activated the lens.
      magnifierTouchMode: savedVideo.magnifierWidgetVisible === undefined || savedVideo.magnifierTouchMode !== false,
      anime4kQuality: normalizedShaderQuality,
      episodesViewMode: normalizeEpisodesViewMode(savedVideo.episodesViewMode),
      customPresets: normalizeCustomPresets(savedVideo.customPresets),
      ...migrateAnimeLook(
        { ...defaults.video.color, ...savedColor },
        normalizedShaderMode,
        normalizedShaderQuality
      ),
    },
    gestures: {
      ...defaults.gestures,
      ...savedGestures,
    },
    shortcuts: mergeSavedShortcuts(
      defaults.shortcuts,
      isPlainObject(saved.shortcuts) ? saved.shortcuts : undefined
    ),
    schoolMode: {
      ...defaults.schoolMode,
      ...savedSchoolMode,
    },
  };
}

export function savePreferences(prefs: PersistentPreferences): boolean {
  return safeWriteJson(PREFS_KEY, prefs);
}

function normalizeStoredBookmarks(
  raw: unknown
): Record<string, VideoBookmark[]> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, VideoBookmark[]> = {};
  for (const [fileId, items] of Object.entries(raw)) {
    if (!Array.isArray(items)) continue;
    const cleaned: VideoBookmark[] = [];
    for (const item of items) {
      if (!isPlainObject(item)) continue;
      const bm = item as Partial<VideoBookmark>;
      if (
        typeof bm.id !== 'string' ||
        typeof bm.fileId !== 'string' ||
        typeof bm.timeSec !== 'number' ||
        !Number.isFinite(bm.timeSec)
      ) {
        continue;
      }
      const note = sanitizeBookmarkNote(bm.note);
      const tags = normalizeBookmarkTags(bm.tags);
      cleaned.push({
        id: bm.id,
        fileId: bm.fileId,
        fileName: typeof bm.fileName === 'string' ? bm.fileName : '',
        timeSec: Math.max(0, bm.timeSec),
        label: typeof bm.label === 'string' && bm.label.trim() ? bm.label.trim().slice(0, 64) : 'Bookmark',
        ...(note ? { note } : {}),
        ...(tags.length > 0 ? { tags } : {}),
        createdAt: typeof bm.createdAt === 'number' ? bm.createdAt : Date.now(),
        ...(typeof bm.thumbnailDataUrl === 'string' && bm.thumbnailDataUrl.startsWith('data:image/')
          ? { thumbnailDataUrl: bm.thumbnailDataUrl }
          : {}),
      });
    }
    if (cleaned.length > 0) {
      result[fileId] = cleaned;
    }
  }
  return result;
}

function normalizeStoredResumeMap(raw: unknown): Record<string, ResumeRecord> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, ResumeRecord> = {};
  for (const [key, item] of Object.entries(raw)) {
    if (!isPlainObject(item)) continue;
    const r = item as Partial<ResumeRecord>;
    if (typeof r.fileId !== 'string' || !r.fileId || typeof r.fileName !== 'string' || !r.fileName) {
      continue;
    }
    out[key] = {
      fileId: r.fileId,
      fileName: r.fileName,
      fileSize: typeof r.fileSize === 'number' && Number.isFinite(r.fileSize) ? r.fileSize : 0,
      positionSec:
        typeof r.positionSec === 'number' && Number.isFinite(r.positionSec)
          ? Math.max(0, r.positionSec)
          : 0,
      durationSec:
        typeof r.durationSec === 'number' && Number.isFinite(r.durationSec)
          ? Math.max(0, r.durationSec)
          : 0,
      completed: Boolean(r.completed),
      updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
      ...(typeof r.thumbnailDataUrl === 'string' && r.thumbnailDataUrl.startsWith('data:image/')
        ? { thumbnailDataUrl: r.thumbnailDataUrl }
        : {}),
      ...(typeof r.lastCapturedAtSec === 'number' && Number.isFinite(r.lastCapturedAtSec)
        ? { lastCapturedAtSec: r.lastCapturedAtSec }
        : {}),
      ...(r.sourceKind === 'file' || r.sourceKind === 'url' || r.sourceKind === 'magnet'
        ? { sourceKind: r.sourceKind }
        : {}),
      ...(typeof r.sourceUrl === 'string' ? { sourceUrl: r.sourceUrl } : {}),
    };
  }
  return out;
}

function normalizeStoredSubtitleOffsets(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
    }
  }
  return out;
}

function normalizeStoredTrackingMap(raw: unknown): Record<string, FileTrackingRecord> {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, FileTrackingRecord> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!isPlainObject(val)) continue;
    const rec = val as Partial<FileTrackingRecord>;
    if (
      typeof rec.fileId !== 'string' ||
      !rec.fileId ||
      !isPlainObject(rec.match) ||
      typeof rec.match.title !== 'string'
    ) {
      continue;
    }
    out[key] = rec as FileTrackingRecord;
  }
  return out;
}

function normalizeLastConfirmedAnime(raw: unknown): ConfirmedAnimeMatch | null {
  if (!isPlainObject(raw)) return null;
  const m = raw as Partial<ConfirmedAnimeMatch>;
  if (typeof m.title !== 'string' || !m.title.trim()) return null;
  return m as ConfirmedAnimeMatch;
}

export function loadPerFileStore(): PerFileStore {
  const defaults = createDefaultPerFileStore();
  const saved = safeReadJson<PerFileStore>(FILES_KEY);
  if (!saved) return defaults;
  return {
    resume: normalizeStoredResumeMap(saved.resume),
    subtitleOffsetsMs: normalizeStoredSubtitleOffsets(saved.subtitleOffsetsMs),
    tracking: normalizeStoredTrackingMap(saved.tracking),
    bookmarks: normalizeStoredBookmarks(saved.bookmarks),
    lastConfirmedAnime: normalizeLastConfirmedAnime(saved.lastConfirmedAnime),
  };
}

export function savePerFileStore(store: PerFileStore): boolean {
  const resumeEntries = Object.entries(store.resume).filter(([, rec]) =>
    Boolean(rec && typeof rec === 'object')
  );
  let nextResume = store.resume;
  if (resumeEntries.length > 120) {
    resumeEntries.sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0));
    nextResume = Object.fromEntries(resumeEntries.slice(0, 120));
  }
  nextResume = pruneResumeThumbnails(nextResume, 5);
  return safeWriteJson(FILES_KEY, { ...store, resume: nextResume });
}

export function loadProviders(): Record<AnimeProviderId, ProviderConnectionConfig> {
  const defaults = createDefaultProviders();
  const saved = safeReadJson<Record<AnimeProviderId, ProviderConnectionConfig>>(PROVIDERS_KEY);
  if (!saved) return defaults;
  return {
    anilist: {
      ...defaults.anilist,
      ...(isPlainObject(saved.anilist) ? saved.anilist : {}),
    },
    mal: {
      ...defaults.mal,
      ...(isPlainObject(saved.mal) ? saved.mal : {}),
    },
  };
}

export function saveProviders(
  providers: Record<AnimeProviderId, ProviderConnectionConfig>
): boolean {
  return safeWriteJson(PROVIDERS_KEY, providers);
}

export function loadRecentFolders(): RecentFolderRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cleaned: RecentFolderRecord[] = [];
    for (const entry of parsed) {
      if (!isPlainObject(entry)) continue;
      const folder = entry as Partial<RecentFolderRecord>;
      if (typeof folder.id !== 'string' || !folder.id || typeof folder.label !== 'string' || !folder.label) {
        continue;
      }
      const sourceKind: RecentFolderRecord['sourceKind'] =
        folder.sourceKind === 'handle' || folder.sourceKind === 'multi-file'
          ? folder.sourceKind
          : 'input';
      cleaned.push({
        id: folder.id,
        label: folder.label,
        sourceKind,
        hasPersistentHandle: Boolean(folder.hasPersistentHandle),
        fileCount:
          typeof folder.fileCount === 'number' && Number.isFinite(folder.fileCount)
            ? Math.max(0, folder.fileCount)
            : 0,
        files: Array.isArray(folder.files)
          ? folder.files.filter((f) => isPlainObject(f))
          : [],
        updatedAt:
          typeof folder.updatedAt === 'number' && Number.isFinite(folder.updatedAt)
            ? folder.updatedAt
            : 0,
        ...(typeof folder.lastPlayedRelativePath === 'string'
          ? { lastPlayedRelativePath: folder.lastPlayedRelativePath }
          : {}),
        ...(typeof folder.lastPlayedFileName === 'string'
          ? { lastPlayedFileName: folder.lastPlayedFileName }
          : {}),
        ...(typeof folder.lastPlayedFileId === 'string'
          ? { lastPlayedFileId: folder.lastPlayedFileId }
          : {}),
      });
      if (cleaned.length >= 12) break;
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveRecentFolders(folders: RecentFolderRecord[]): boolean {
  return safeWriteJson(RECENT_FOLDERS_KEY, folders.slice(0, 12));
}

export function detectProxyEnvironment(): {
  isProxied: boolean;
  hint: string | null;
} {
  if (typeof window === 'undefined') return { isProxied: false, hint: null };
  const path = window.location.pathname;
  if (/\/proxy\/https?:/i.test(path) || /\/service\/|\/scramjet\/|\/uv\//i.test(path)) {
    return {
      isProxied: true,
      hint: 'Proxy wrapper detected. Local playback works on-device, but open the directly hosted origin before signing into AniList or MAL.',
    };
  }
  return { isProxied: false, hint: null };
}

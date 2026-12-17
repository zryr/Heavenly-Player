export type PlaybackStatus =
  | 'idle'
  | 'opening'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'seeking'
  | 'buffering'
  | 'ended'
  | 'error';

export type EngineKind = 'movi' | 'native';

export type SubtitleRole =
  | 'dialogue'
  | 'signs'
  | 'sdh'
  | 'forced'
  | 'commentary'
  | 'unknown';

export type AudioRole = 'main' | 'dub' | 'commentary' | 'descriptive' | 'unknown';

export interface MediaAudioTrack {
  id: number;
  language: string; // normalized BCP-47 / ISO tag or 'und'
  languageLabel: string; // e.g. 'Japanese', 'English'
  rawLanguage?: string;
  title?: string;
  label: string; // Full display label
  role: AudioRole;
  codec: string;
  channels: number;
  sampleRate: number;
  active: boolean;
}

export interface MediaSubtitleTrack {
  id: string; // 'emb:3' or 'ext:1'
  engineTrackId: number | null;
  source: 'embedded' | 'external';
  format: 'ass' | 'ssa' | 'srt' | 'vtt' | 'bitmap' | 'text';
  language: string;
  languageLabel: string;
  rawLanguage?: string;
  title?: string;
  label: string;
  role: SubtitleRole;
  isImageBased: boolean;
  active: boolean;
  rawContent?: string;
  fileName?: string;
}

export interface TranscriptCue {
  id: string;
  index: number;
  start: number; // original start time in seconds
  end: number; // original end time in seconds
  text: string;
  speaker?: string;
  style?: string;
}

export interface EmbeddedFontAsset {
  name: string;
  sizeBytes: number;
  data: Uint8Array;
}

export interface MediaChapter {
  title: string;
  start: number;
  end: number;
}

export type SkipCueKind = 'intro' | 'outro';

export interface SkipCueInterval {
  kind: SkipCueKind;
  label: string;
  start: number;
  end: number;
  chapterTitle: string;
}

export interface NormalizedChapter {
  id: string;
  index: number;
  title: string;
  start: number;
  end: number;
  duration: number;
  skipKind: SkipCueKind | null;
  skipCue: SkipCueInterval | null;
}

export type VideoFitMode = 'fit' | 'fill' | 'stretch' | 'zoom';

export type BuiltInColorPresetId =
  | 'neutral'
  | 'anime-4k'
  | 'warm-cinema'
  | 'crisp-anime'
  | 'vivid-pop'
  | 'night-soft'
  | 'dark'
  | 'monochrome';

export interface VideoColorSettings {
  preset: BuiltInColorPresetId | string; // Built-in id, 'custom', or custom preset id (`custom:...`)
  brightness: number; // 0.5 to 1.5, default 1
  contrast: number; // 0.5 to 1.5, default 1
  saturation: number; // 0 to 2, default 1
  gamma: number; // 0.5 to 2.0, neutral 1.00 (nonlinear midtone lift/deepen)
  warmth: number; // -30 to +30, default 0
  hue: number; // -180 to +180 degrees, default 0
}

export type Anime4KMode = 'off' | 'lite' | 'A' | 'B' | 'C' | 'A+A' | 'B+B' | 'C+A';

export type Anime4KQuality = 'mid' | 'high';

export type Anime4KStatus =
  | 'off'
  | 'initializing'
  | 'active'
  | 'unsupported'
  | 'fallback';

export interface CustomVisualPreset {
  schemaVersion: 2;
  id: string;
  name: string;
  shaderMode: Anime4KMode;
  shaderQuality: Anime4KQuality;
  color: Omit<VideoColorSettings, 'preset'>;
  createdAt: number;
  updatedAt: number;
}

export interface MagnifierSettings {
  enabled: boolean;
  strength: number; // 1.5 to 4.0
  diameter: number; // 110 to 280 px
  showBorder: boolean;
  touchMode: boolean; // explicit opt-in touch loupe mode
}

export interface GestureSettings {
  leftBrightnessDrag: boolean;
  rightVolumeDrag: boolean;
  horizontalSeekDrag: boolean;
  holdToSpeed: boolean;
  holdSpeedDragUp: boolean;
}

export type EqPresetId = 'flat' | 'dialogue' | 'bass-cut' | 'cinema' | 'late-night' | 'custom';

export interface AudioEqSettings {
  bypass: boolean;
  preset: EqPresetId;
  // 5 bands: 60Hz, 230Hz, 910Hz, 3.6kHz, 12kHz (dB, -12 to +12)
  bands: [number, number, number, number, number];
}

export type SubtitleRenderMode = 'off' | 'libass-wasm' | 'basic-text' | 'image' | 'unavailable';

export interface PlaybackDiagnostics {
  engine: EngineKind;
  container: string;
  fileName: string;
  fileSizeBytes: number;
  videoCodec: string;
  videoDecoder: string;
  resolution: string;
  sourceFps: number | null;
  measuredFps: number | null;
  displayHz: number | null;
  framesPresented: number;
  framesDropped: number;
  audioCodec: string;
  audioChannels: number;
  audioSampleRate: number;
  audioGraphStatus: 'connected' | 'direct' | 'unavailable';
  subtitleRenderMode: SubtitleRenderMode;
  embeddedFonts: string[];
  anime4kStatus: Anime4KStatus;
  anime4kNote?: string;
  anime4kBackend?: 'webgl2' | 'none';
  maxPlaybackRate?: number;
  actualPlaybackRate?: number;
  chapterCount?: number;
  lastError?: string;
  recoveryReason?: 'audio-suspended' | 'file-revoked' | null;
}

export interface ResumeRecord {
  fileId: string;
  fileName: string;
  fileSize: number;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
  completed?: boolean;
  thumbnailDataUrl?: string;
  lastCapturedAtSec?: number;
  sourceKind?: 'file' | 'url' | 'magnet';
  sourceUrl?: string;
}

export interface VideoBookmark {
  id: string;
  fileId: string;
  fileName: string;
  timeSec: number;
  label: string;
  note?: string;
  tags?: string[];
  createdAt: number;
  thumbnailDataUrl?: string;
}

export interface AutoSkipSuggestion {
  detectedAtSec: number;
  targetSec: number;
  skipDeltaSec: number;
  reason: 'black-frame' | 'audio-drop' | 'combined';
  reasonLabel: string;
}

export type SubtitleBackgroundStyle = 'translucent' | 'solid' | 'outline';

export type SubtitleVerticalPosition = 'low' | 'standard' | 'raised';

export interface SubtitleAppearanceSettings {
  fontScalePct: number; // 75 to 160, default 100
  backgroundStyle: SubtitleBackgroundStyle;
  position: SubtitleVerticalPosition;
}

export interface SubtitlePreference {
  enabled: boolean;
  language: string | null;
  role: SubtitleRole | null;
  libassEnabled: boolean;
  suppressNextAutoPicker: boolean;
  appearance: SubtitleAppearanceSettings;
}

export type AudioLoudnessMode = 'off' | 'dialogue' | 'night' | 'leveler' | 'drc' | 'strong' | 'voice';
export type SpeechBoost = 'off' | 'light' | 'clear' | 'strong';

export interface AudioPreference {
  preferredLanguage: string | null;
  volume: number;
  muted: boolean;
  volumeBoostPct: number; // 100 to 200
  loudnessMode: AudioLoudnessMode;
  speechBoost: SpeechBoost;
  eq: AudioEqSettings;
  visualizerEnabled: boolean;
}

export type EpisodesViewMode = 'list' | 'grid';

export interface VideoPreference {
  fitMode: VideoFitMode;
  zoomAmount: number; // 1.0 to 2.5
  rotationDeg: 0 | 90 | 180 | 270;
  color: VideoColorSettings;
  anime4kMode: Anime4KMode;
  anime4kQuality: Anime4KQuality;
  customPresets: CustomVisualPreset[];
  fpsOverlay: boolean;
  magnifierWidgetVisible: boolean;
  magnifierStrength: number; // 1.5 to 4.0
  magnifierDiameter: number; // 110 to 280 px
  magnifierShowBorder: boolean;
  magnifierTouchMode: boolean;
  playbackRate: number;
  showSkipCues: boolean;
  autoSkipIntroDetection: boolean;
  showBatteryOverlay: boolean;
  showShortcutOverlay: boolean;
  episodesViewMode: EpisodesViewMode;
  torrentBridgeUrl: string;
}

export type ShortcutActionId =
  | 'playPause'
  | 'playPauseAlt'
  | 'seekBackShort'
  | 'seekForwardShort'
  | 'seekBackLong'
  | 'seekForwardLong'
  | 'volumeUp'
  | 'volumeDown'
  | 'mute'
  | 'fullscreen'
  | 'toggleSubtitles'
  | 'openAudioMenu'
  | 'toggleZoom'
  | 'toggleFps'
  | 'speedDown'
  | 'speedUp'
  | 'toggleTranscript'
  | 'addBookmark'
  | 'prevBookmark'
  | 'nextBookmark'
  | 'goToTime'
  | 'frameStepBack'
  | 'frameStepForward'
  | 'prevChapter'
  | 'nextChapter'
  | 'prevEpisode'
  | 'nextEpisode'
  | 'captureFrame'
  | 'abLoop'
  | 'toggleLock'
  | 'openShortcutsOverlay'
  | 'panic';

export type ShortcutMap = Record<ShortcutActionId, string>;

export interface SchoolModeSettings {
  enabled: boolean;
  showTouchPanicButton: boolean;
  enablePanicShortcut: boolean;
  redirectUrl: string;
  customTabTitle: string;
  customFaviconPreset: 'default' | 'docs' | 'sheets' | 'canvas' | 'calendar' | 'custom';
  customFaviconUrl: string;
  cloakWhenInactive: boolean;
}

export interface ParsedFilename {
  rawName: string;
  releaseGroup: string | null;
  title: string;
  cleanedTitle: string;
  season: number | null;
  episode: number | null;
  episodeEnd: number | null; // non-null for ranges like 03-04
  releaseVersion: number | null; // e.g., 2 from 03v2
  isSpecial: boolean;
  specialLabel: string | null;
  isAbsoluteNumbering: boolean;
  resolution: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
  checksum: string | null;
  isWesternTvPattern: boolean;
  isLikelyAnime: boolean;
  needsReview: boolean;
  reviewReasons: string[];
}

export type AnimeProviderId = 'anilist' | 'mal';

export interface ProviderConnectionConfig {
  enabled: boolean;
  connected: boolean;
  username?: string;
  accessToken?: string;
  expiresAt?: number;
  clientId?: string;
  connectorUrl?: string; // Optional external MAL OAuth proxy URL
  lastError?: string;
}

export interface AnimeCandidate {
  id: string;
  provider: AnimeProviderId | 'local';
  anilistId?: number;
  malId?: number;
  title: string;
  nativeTitle?: string;
  englishTitle?: string;
  episodes: number | null;
  seasonYear?: number;
  format?: string;
  coverImage?: string;
  existingStatus?: 'CURRENT' | 'COMPLETED' | 'PAUSED' | 'DROPPED' | 'PLANNING' | 'REPEATING';
  existingProgress?: number;
  existingRepeat?: number;
}

export interface ConfirmedAnimeMatch {
  title: string;
  anilistId?: number;
  malId?: number;
  episode: number | null;
  episodeEnd?: number | null;
  totalEpisodes?: number | null;
  season?: number | null;
  confirmedAt: number;
  source: 'detected' | 'manual' | 'same-show';
  existingStatus?: AnimeCandidate['existingStatus'];
  existingProgress?: number;
}

export interface ProviderWriteStatus {
  provider: AnimeProviderId;
  status: 'idle' | 'syncing' | 'synced' | 'error' | 'skipped' | 'disabled';
  message?: string;
  updatedProgress?: number;
  updatedAt?: number;
}

export interface FileTrackingRecord {
  fileId: string;
  match: ConfirmedAnimeMatch;
  markedWatching: boolean;
  endPromptHandled: boolean;
  watchedConfirmed: boolean;
  providerResults: Partial<Record<AnimeProviderId, ProviderWriteStatus>>;
}

export interface EpisodeQueueItem {
  id: string; // stable relativePath or fileName+size key
  file: File;
  fileHandle?: FileSystemFileHandle;
  fileName: string;
  relativePath: string;
  fileSize: number;
  fileId?: string;
  displayLabel: string;
  episodeBadge: string | null;
  season: number | null;
  episode: number | null;
  seasonLabel?: string | null;
  partLabel?: string | null;
  isSpecial?: boolean;
  sourceFolder?: string | null;
  confidentOrder: boolean;
}

export interface StoredFolderFileMeta {
  relativePath: string;
  fileName: string;
  fileSize: number;
  lastModified: number;
  fileId?: string;
  displayLabel: string;
  episodeBadge: string | null;
}

export interface RecentFolderRecord {
  id: string;
  label: string;
  sourceKind: 'handle' | 'input' | 'multi-file';
  hasPersistentHandle: boolean;
  fileCount: number;
  lastPlayedRelativePath?: string;
  lastPlayedFileName?: string;
  lastPlayedFileId?: string;
  files: StoredFolderFileMeta[];
  updatedAt: number;
}

export interface PersistentPreferences {
  audio: AudioPreference;
  subtitles: SubtitlePreference;
  video: VideoPreference;
  gestures: GestureSettings;
  shortcuts: ShortcutMap;
  schoolMode: SchoolModeSettings;
}

export type ActiveMenuId =
  | null
  | 'audio'
  | 'subtitles'
  | 'video'
  | 'episodes'
  | 'chapters'
  | 'gototime'
  | 'bookmarks'
  | 'more'
  | 'anime'
  | 'shortcuts'
  | 'settings';

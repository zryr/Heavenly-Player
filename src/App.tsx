import { flushSync } from 'react-dom';
import { usesMobileAppleGpu } from './lib/anime4kChain';
import { clearReload, findResumeFile, readReload, rememberReload } from './lib/localRecovery';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Camera,
  Captions,
  Check,
  ChevronLeft,
  FastForward,
  FolderOpen,
  ListVideo,
  Maximize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  StepBack,
  StepForward,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, animate, motion, useMotionValue } from 'motion/react';

import { AnimeSyncStatusBadge } from './components/AnimeSyncStatusBadge';
import { AnimeTrackerPanel } from './components/AnimeTrackerPanel';
import { VideoColorTransfer } from './components/VideoColorTransfer';
import { AudioVisualizer } from './components/AudioVisualizer';
import { BasicSubtitleOverlay } from './components/BasicSubtitleOverlay';
import { BatteryOverlay } from './components/BatteryOverlay';
import { BufferingOverlay } from './components/BufferingOverlay';
import { ContinueWatchingModal } from './components/ContinueWatchingModal';
import { FpsOverlay } from './components/FpsOverlay';
import { HeavenlyLogo } from './components/HeavenlyLogo';
import { IdleStage, type ActiveMagnetInspectState } from './components/IdleStage';
import { MagnifierLens } from './components/MagnifierLens';
import { OverlayShell } from './components/OverlayShell';
import {
  NonBlockingBanners,
  ResumeModal,
  WatchConfirmModal,
} from './components/PromptModals';
import { ScreenLockOverlay } from './components/ScreenLockOverlay';
import { SettingsModal, type SettingsTabId } from './components/SettingsModal';
import { ShortcutFeedbackOverlay } from './components/ShortcutFeedbackOverlay';
import { SplitCompareOverlay } from './components/SplitCompareOverlay';
import { TransportBar } from './components/TransportBar';
import { UpNextOverlay } from './components/UpNextOverlay';
import { AudioMenu } from './components/menus/AudioMenu';
import {
  BookmarksMenu,
  type RecentlySavedBookmarkNotice,
} from './components/menus/BookmarksMenu';
import { EpisodesMenu } from './components/menus/EpisodesMenu';
import { MoreToolsMenu } from './components/menus/MoreToolsMenu';
import { ShortcutsOverlayMenu } from './components/menus/ShortcutsOverlayMenu';
import { SubtitleMenu, type SubtitleMenuView } from './components/menus/SubtitleMenu';
import { VideoMenu } from './components/menus/VideoMenu';

import {
  MediaSessionController,
  type MediaSessionSnapshot,
} from './engine/MediaSessionController';
import { isWebGL2Supported } from './engine/anime4kPipeline';
import { SeekThumbnailSampler } from './engine/seekThumbnailSampler';
import {
  buildPendingSyncResults,
  completeMalAuth,
  buildSameShowFallback,
  computeAnimeSyncBadgeState,
  officialAdapters,
  shouldPromptWatchedOnEnded,
  syncWithProviders,
} from './lib/animeTracker';
import {
  clampVolumeBoostPct,
  formatEffectiveVolumeLabel,
  LOUDNESS_MODE_PRESETS,
  pickPreferredAudioTrack,
} from './lib/audioLogic';
import {
  normalizeBatteryReading,
  type BatteryManagerLike,
  type BatteryStatusReading,
  type NavigatorWithBattery,
} from './lib/batteryLogic';
import {
  deleteBookmarkFromMap,
  getAllBookmarksFlattened,
  mergeImportedBookmarksForFile,
  renameBookmarkInMap,
  resolveBookmarkStepTarget,
  updateBookmarkInMap,
  upsertBookmarkForFile,
} from './lib/bookmarkLogic';
import type { BookmarkImportCandidate } from './lib/bookmarkExportLogic';
import {
  computeMiniPlayerCornerAnchor,
  computePlayerStageLayout,
  getBookmarkSaveBadgeMotionSpec,
  getFullWindowScaleImpulse,
  getFullWindowStageTransition,
  getIdleBackdropMotionSpec,
  getMiniPlayerCornerClasses,
  getMiniPlayerLayoutTransition,
  getStageModeShellMotionSpec,
  getStageOverlayTransition,
  getTopChromeMotionSpec,
  HUD_BADGE_SPRING,
  LAYOUT_SETTLE_EASE,
  POPOVER_SURFACE_SPRING,
  resolveMiniPlayerSnapCorner,
  resolvePlayerStageMode,
  shouldHideStageCursor,
  shouldKeepControlsVisible,
  type MiniPlayerCorner,
} from './lib/layoutTransitionLogic';
import {
  bindNavigatorMediaSessionHandlers,
  buildBrowserMediaMetadata,
  buildSafeMediaPositionState,
  syncNavigatorMediaPositionState,
  syncNavigatorMediaSessionMetadata,
} from './lib/browserMediaSession';
import {
  adjustSleepTimerMinutes,
  computeSleepFadeVolume,
  createEndOfEpisodeSleepTimer,
  createOffSleepTimer,
  createTimedSleepTimer,
  formatSleepTimerLabel,
  getSleepTimerRemainingSec,
  normalizeSleepAction,
  SLEEP_FADE_DURATION_SEC,
  updateSleepTimerOptions,
  type SleepTimerOptions,
  type SleepTimerState,
} from './lib/sleepTimerLogic';
import {
  computeMiniPlayerKeyboardSeekTime,
  computeMiniPlayerProgressPct,
  computeMiniPlayerSeekTime,
  formatSplitEnhancementSummary,
  hasActiveVisualEnhancement,
  shouldShowMiniPlayerControls,
  SPLIT_COMPARE_DEFAULT_PCT,
} from './lib/splitCompareLogic';
import {
  findActiveSkipCue,
  normalizeChaptersForDisplay,
  resolveChapterStepTarget,
} from './lib/chapterLogic';
import { normalizeSubtitleAppearance } from './lib/subtitleStyleLogic';
import {
  buildVideoColorFilterCss,
  NEUTRAL_COLOR_VALUES,
} from './lib/colorPresetLogic';
import {
  computeFileFingerprint,
  createUpdatedResumeRecord,
  shouldOfferResume,
} from './lib/fileIdentity';
import { parseMediaFilename } from './lib/filenameParser';
import {
  buildSortedEpisodeQueue,
  buildTemporaryDropPlaylist,
  formatSeasonQueueSummary,
  getLocalFileSidecarKey,
  groupEpisodesBySeason,
  inferFolderLabel,
  isExternalSubtitleFilename,
  isPlayableVideoFilename,
  matchReimportedFileConservatively,
  removeEpisodeFromQueue,
  resolveCompanionSubtitlesForDrop,
  resolveCompanionSubtitlesForFolder,
  type RawFolderFileEntry,
} from './lib/folderLogic';
import {
  collectEntriesFromDataTransfer,
  deleteDirectoryHandle,
  ensureDirectoryReadPermission,
  loadDirectoryHandle,
  pickLocalDirectory,
  readFolderMediaEntriesFromDirectoryHandle,
  saveDirectoryHandle,
  supportsDirectoryPicker,
} from './lib/folderStore';
import { formatTime } from './lib/format';
import {
  activateHoldSpeedGesture,
  advanceGestureMove,
  createIdleGestureState,
  finishGestureSequence,
  HOLD_ACTIVATION_MS,
  isGestureExcludedTarget,
  startGestureSequence,
  type GestureState,
} from './lib/gestureLogic';
import {
  computeMeanFrameLuma,
  computeTimeDomainRms,
  createIntroDetectorState,
  dismissIntroSuggestion,
  evaluateIntroTransitionSample,
} from './lib/introDetectorLogic';
import {
  activateLockControl,
  createUnlockedState,
  expireUnlockConfirmation,
  UNLOCK_CONFIRM_WINDOW_MS,
  type ScreenLockState,
} from './lib/lockLogic';
import { stepPlaybackRate } from './lib/playbackRateLogic';
import {
  advanceAbLoop,
  buildFrameCaptureFilename,
  computeFrameStepTarget,
  EMPTY_AB_LOOP,
  getAbLoopPhase,
  getAbLoopWrapTarget,
  resolveUpNextEpisode,
  setAbLoopEnd,
  setAbLoopStart,
  type AbLoopState,
} from './lib/playbackToolsLogic';
import {
  parseMediaLinkInput,
  parseTorrentBytes,
  resolveTorrentBridgeUrl,
} from './lib/mediaLinkLogic';
import {
  captureFrameThumbnail,
  selectRecentlyWatched,
  type RecentlyWatchedItem,
} from './lib/recentlyWatchedLogic';
import {
  broadcastProgressDelete,
  broadcastProgressUpsert,
  deleteFileHandle,
  deleteProgressRecord,
  ensureFileHandleReadPermission,
  listSavedFileHandleIds,
  loadAllProgressRecords,
  loadFileHandle,
  loadProgressRecord,
  pruneOldProgressRecords,
  putProgressRecord,
  putProgressRecordsBatch,
  saveFileHandle,
  subscribeProgressSync,
} from './lib/progressStore';
import {
  mergeResumeRecord,
  mergeResumeRecordMaps,
  removeProgressRecordFromMap,
  shouldPersistProgressUpdate,
  toggleEpisodeWatchedRecord,
} from './lib/progressSyncLogic';
import {
  buildProfileBackupFilename,
  exportPlayerProfileBackup,
  parsePlayerProfileBackup,
} from './lib/profileBackupLogic';
import {
  applyTabIdentityToDocument,
  resolveEffectiveTabIdentity,
  validatePanicRedirectUrl,
} from './lib/schoolMode';
import {
  createShortcutToastPayload,
  SHORTCUT_OVERLAY_DURATION_MS,
  type ShortcutFeedbackPayload,
} from './lib/shortcutOverlayLogic';
import {
  eventToBinding,
  formatBindingLabel,
  isEditableEventTarget,
  matchShortcutAction,
  SHORTCUT_DEFINITIONS,
} from './lib/shortcuts';
import {
  detectProxyEnvironment,
  loadPerFileStore,
  loadPreferences,
  loadProviders,
  loadRecentFolders,
  savePerFileStore,
  savePreferences,
  saveProviders,
  saveRecentFolders,
  type PerFileStore,
} from './lib/storage';
import {
  applyExplicitSubtitleChoice,
  applySubtitlePickerDismissed,
  resolveInitialSubtitleSelection,
} from './lib/subtitleLogic';
import type {
  ActiveMenuId,
  Anime4KMode,
  Anime4KQuality,
  AnimeCandidate,
  AnimeProviderId,
  AudioEqSettings,
  AudioLoudnessMode,
  AutoSkipSuggestion,
  ConfirmedAnimeMatch,
  EpisodeQueueItem,
  EpisodesViewMode,
  GestureSettings,
  NormalizedChapter,
  ParsedFilename,
  PersistentPreferences,
  ProviderConnectionConfig,
  RecentFolderRecord,
  ResumeRecord,
  SchoolModeSettings,
  ShortcutActionId,
  ShortcutMap,
} from './types/player';

const appleMobile = typeof navigator !== 'undefined' &&
  usesMobileAppleGpu(navigator.platform, navigator.maxTouchPoints, navigator.userAgent);

export default function App() {
  const [surfaceKey, setSurfaceKey] = useState(0);
  const [reloadTarget, setReloadTarget] = useState(readReload);
  useEffect(() => { clearReload(); }, []);
  const [prefs, setPrefs] = useState<PersistentPreferences>(() => loadPreferences());
  const [fileStore, setFileStore] = useState<PerFileStore>(() => loadPerFileStore());
  const [providers, setProviders] = useState<
    Record<AnimeProviderId, ProviderConnectionConfig>
  >(() => loadProviders());
  const [recentFolders, setRecentFolders] = useState<RecentFolderRecord[]>(() =>
    loadRecentFolders()
  );

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const fileStoreRef = useRef(fileStore);
  fileStoreRef.current = fileStore;
  const providersRef = useRef(providers);
  providersRef.current = providers;

  // IndexedDB cross-session playback progress & file handle hydration state
  const [savedFileHandleIds, setSavedFileHandleIds] = useState<string[]>([]);
  const savedFileHandleIdsRef = useRef<string[]>(savedFileHandleIds);
  savedFileHandleIdsRef.current = savedFileHandleIds;
  const progressHydratedRef = useRef<boolean>(false);
  const lastSyncedProgressRef = useRef<Record<string, ResumeRecord>>({});

  const proxyInfo = useMemo(() => detectProxyEnvironment(), []);
  const webgl2Supported = useMemo(() => isWebGL2Supported(), []);

  // Media controller & DOM refs
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const videoBoxRef = useRef<HTMLDivElement | null>(null);
  const [videoStageEl, setVideoStageEl] = useState<HTMLDivElement | null>(null);
  const handleVideoStageRef = useCallback((el: HTMLDivElement | null) => {
    videoBoxRef.current = el;
    setVideoStageEl((prev) => (prev === el ? prev : el));
  }, []);
  const moviCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const nativeVideoRef = useRef<HTMLVideoElement | null>(null);
  const subtitleLayerRef = useRef<HTMLDivElement | null>(null);
  const anime4kCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const multiFileInputRef = useRef<HTMLInputElement | null>(null);
  const controllerRef = useRef<MediaSessionController | null>(null);

  const [session, setSession] = useState<MediaSessionSnapshot | null>(null);
  const [activeMenu, setActiveMenu] = useState<ActiveMenuId>(null);
  const [videoMenuOpenSleep, setVideoMenuOpenSleep] = useState(false);
  const [subtitleMenuView, setSubtitleMenuView] = useState<SubtitleMenuView>('tracks');
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>('gestures');
  const [compareBypass, setCompareBypass] = useState(false);

  // Episode queue & folder state
  const [episodeQueue, setEpisodeQueue] = useState<EpisodeQueueItem[]>([]);
  const [currentEpisodeIndex, setCurrentEpisodeIndex] = useState<number>(-1);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [activeFolderLabel, setActiveFolderLabel] = useState<string>('');
  const [isTemporaryPlaylist, setIsTemporaryPlaylist] = useState(false);
  const [homeFolderNotice, setHomeFolderNotice] = useState<string | null>(null);
  const pendingReconnectFolderRef = useRef<RecentFolderRecord | null>(null);
  const appendTempPlaylistRef = useRef(false);

  // In-page Mini-Player & PiP notice
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  const [miniPlayerCorner, setMiniPlayerCorner] = useState<MiniPlayerCorner>('bottom-right');
  const [miniPlayerHovered, setMiniPlayerHovered] = useState(false);
  const [miniPlayerFocused, setMiniPlayerFocused] = useState(false);
  const suppressMiniClickRef = useRef(false);
  const miniDragX = useMotionValue(0);
  const miniDragY = useMotionValue(0);
  const stageScalePulse = useMotionValue(1);
  const prevFullWindowModeRef = useRef(false);
  const [pipNote, setPipNote] = useState<string | null>(null);
  const pipNoteTimerRef = useRef<number | null>(null);

  // Interactive Split-Screen Before/After Visual Compare Curtain
  const [splitCompareActive, setSplitCompareActive] = useState(false);
  const [splitComparePct, setSplitComparePct] = useState(SPLIT_COMPARE_DEFAULT_PCT);
  const [splitCompareSwapped, setSplitCompareSwapped] = useState(false);

  // Screen Lock (two-tap unlock)
  const [lockState, setLockState] = useState<ScreenLockState>(() => createUnlockedState());
  const lockExpiryTimerRef = useRef<number | null>(null);

  // Interactive chrome visibility, scrubbing, drag-and-drop, zoom animation
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [isControlsHovered, setIsControlsHovered] = useState(false);
  const [isControlsFocused, setIsControlsFocused] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragFileCount, setDragFileCount] = useState(0);
  const sidecarSubtitlesRef = useRef<Map<string, File[]>>(new Map());
  const [isZoomDragging, setIsZoomDragging] = useState(false);
  const [dimensionsReady, setDimensionsReady] = useState(false);
  const [interactionStamp, setInteractionStamp] = useState(0);
  const [isRemappingShortcut, setIsRemappingShortcut] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFullWindow, setIsFullWindow] = useState(false);
  const [batteryStatus, setBatteryStatus] = useState<BatteryStatusReading | null>(null);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  const [lensActive, setLensActive] = useState(false);
  const toggleLens = (point?: { x: number; y: number }) => {
    const rect = videoBoxRef.current?.getBoundingClientRect();
    setLensActive(!lensActive);
    setMagnifierPos(lensActive ? null : point ?? (rect
      ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      : null));
    announce(lensActive ? 'Magnifier off' : 'Magnifier on');
  };
  // Magnifier pointer tracking
  const [magnifierPos, setMagnifierPos] = useState<{ x: number; y: number } | null>(null);

  // Touch gesture sequence state machine
  const gestureRef = useRef<GestureState>(createIdleGestureState());
  const holdTimerRef = useRef<number | null>(null);
  const gestureStartSnapshotRef = useRef<{ brightness: number; volume: number; timeSec: number }>({
    brightness: 1,
    volume: 1,
    timeSec: 0,
  });
  const suppressNextClickRef = useRef(false);
  const [activeGestureHud, setActiveGestureHud] = useState<{
    kind: 'brightness' | 'volume' | 'seek' | 'hold-speed';
    label: string;
    detail?: string;
  } | null>(null);

  // Sequenced blocking prompt queue: Resume -> Missing Subtitle Picker -> End Watch Confirm
  const [pendingResume, setPendingResume] = useState<ResumeRecord | null>(null);
  const [pendingAutoSubtitlePicker, setPendingAutoSubtitlePicker] = useState(false);
  const [subtitleAutoOpened, setSubtitleAutoOpened] = useState(false);
  const [watchConfirmOpen, setWatchConfirmOpen] = useState(false);
  const [skipWarning, setSkipWarning] = useState<{
    provider: string;
    skippedEpisodes: number[];
  } | null>(null);

  // Non-blocking anime detection & search state
  const [parsedFilename, setParsedFilename] = useState<ParsedFilename | null>(null);
  const [animeSuggestionDismissed, setAnimeSuggestionDismissed] = useState(false);
  const [animeSearchResults, setAnimeSearchResults] = useState<AnimeCandidate[]>([]);
  const [animeSearching, setAnimeSearching] = useState(false);
  const [animeSearchError, setAnimeSearchError] = useState<string | null>(null);

  // Automated Skip Intro (+90s) transition detector state
  const introDetectorRef = useRef(createIntroDetectorState());
  const introSampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const introAudioBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const [autoSkipSuggestion, setAutoSkipSuggestion] = useState<AutoSkipSuggestion | null>(null);

  // Offscreen seek-bar & chapter thumbnail frame sampler (isolated from active playback)
  const [thumbnailSampler] = useState(() => new SeekThumbnailSampler());

  // Home screen Continue Watching 5-video carousel modal & URL/Magnet state
  const [continueCarouselOpen, setContinueCarouselOpen] = useState(Boolean(reloadTarget));
  const [continueCarouselInitialId, setContinueCarouselInitialId] = useState<string | null>(reloadTarget?.fileId ?? null);
  const pendingContinueSeekRef = useRef<{ positionSec: number; fileId?: string; safeMode?: boolean } | null>(null);
  const [homeLinkError, setHomeLinkError] = useState<string | null>(null);
  const [inspectedMagnet, setInspectedMagnet] = useState<ActiveMagnetInspectState | null>(null);

  // Transient HUD indicator (Play/Pause/Skip/Volume/Zoom/Bookmark) + Keyboard Shortcut Overlay + ARIA live region
  const [hudBadge, setHudBadge] = useState<{ id: number; icon: string; text: string } | null>(
    null
  );
  const [shortcutToast, setShortcutToast] = useState<ShortcutFeedbackPayload | null>(null);
  const shortcutToastRef = useRef<ShortcutFeedbackPayload | null>(null);
  const shortcutToastTimerRef = useRef<number | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const hideControlsTimerRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);

  // Precision A–B Segment Loop, Single-Video Repeat, Frame Capture Shutter, and Up Next Countdown
  const [abLoop, setAbLoop] = useState<AbLoopState>(EMPTY_AB_LOOP);
  const abLoopRef = useRef<AbLoopState>(EMPTY_AB_LOOP);
  abLoopRef.current = abLoop;
  const abLoopLastWrapAtRef = useRef<number>(0);

  const [repeatVideo, setRepeatVideo] = useState(false);
  const repeatVideoRef = useRef(false);
  repeatVideoRef.current = repeatVideo;

  const [sleepTimer, setSleepTimer] = useState<SleepTimerState>(() => createOffSleepTimer());
  const sleepTimerRef = useRef<SleepTimerState>(sleepTimer);
  sleepTimerRef.current = sleepTimer;
  const [sleepClockMs, setSleepClockMs] = useState<number>(() => Date.now());
  const sleepFadeActiveRef = useRef(false);

  const [shutterFlashId, setShutterFlashId] = useState<number>(0);
  const shutterTimerRef = useRef<number | null>(null);

  const [recentlySavedBookmark, setRecentlySavedBookmark] =
    useState<RecentlySavedBookmarkNotice | null>(null);
  const bookmarkPulseSeqRef = useRef<number>(0);
  const bookmarkPulseTimerRef = useRef<number | null>(null);

  const triggerBookmarkSavePulse = useCallback(
    (id: string, timeSec: number, updated: boolean) => {
      const nextPulseKey = ++bookmarkPulseSeqRef.current;
      setRecentlySavedBookmark({ id, pulseKey: nextPulseKey, timeSec, updated });
      if (bookmarkPulseTimerRef.current !== null) {
        window.clearTimeout(bookmarkPulseTimerRef.current);
      }
      bookmarkPulseTimerRef.current = window.setTimeout(() => {
        setRecentlySavedBookmark(null);
        bookmarkPulseTimerRef.current = null;
      }, 1800);
    },
    []
  );

  const [upNextState, setUpNextState] = useState<{
    nextIndex: number;
    item: EpisodeQueueItem;
    secondsRemaining: number;
    totalSeconds: number;
  } | null>(null);

  const episodeQueueRef = useRef<EpisodeQueueItem[]>(episodeQueue);
  episodeQueueRef.current = episodeQueue;
  const currentEpisodeIndexRef = useRef<number>(currentEpisodeIndex);
  currentEpisodeIndexRef.current = currentEpisodeIndex;

  const announce = useCallback((msg: string) => {
    setLiveAnnouncement('');
    window.requestAnimationFrame(() => setLiveAnnouncement(msg));
  }, []);

  const flashHud = useCallback((icon: string, text: string, durationMs = 700) => {
    setHudBadge({ id: Date.now(), icon, text });
    if (hudTimerRef.current !== null) window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudBadge(null), durationMs);
  }, []);

  const flashShortcutOverlay = useCallback(
    (actionId: ShortcutActionId, binding: string, detail?: string) => {
      if (!prefsRef.current.video.showShortcutOverlay) return;
      // Suppress overlapping center HUD badge so keyboard feedback stays clean & singular
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
        hudTimerRef.current = null;
      }
      setHudBadge(null);

      const next = createShortcutToastPayload({
        actionId,
        binding,
        detail,
        previous: shortcutToastRef.current,
        durationMs: SHORTCUT_OVERLAY_DURATION_MS,
      });
      shortcutToastRef.current = next;
      setShortcutToast(next);

      if (shortcutToastTimerRef.current !== null) {
        window.clearTimeout(shortcutToastTimerRef.current);
      }
      shortcutToastTimerRef.current = window.setTimeout(() => {
        shortcutToastRef.current = null;
        setShortcutToast(null);
      }, next.durationMs);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (shortcutToastTimerRef.current !== null) {
        window.clearTimeout(shortcutToastTimerRef.current);
      }
    };
  }, []);

  const flashPipNote = useCallback((msg: string) => {
    setPipNote(msg);
    if (pipNoteTimerRef.current !== null) window.clearTimeout(pipNoteTimerRef.current);
    pipNoteTimerRef.current = window.setTimeout(() => setPipNote(null), 4500);
  }, []);

  // Persist preferences, per-file store, providers, and recent folders
  useEffect(() => {
    savePreferences(prefs);
  }, [prefs]);

  useEffect(() => {
    savePerFileStore(fileStore);
  }, [fileStore]);

  useEffect(() => {
    saveProviders(providers);
  }, [providers]);

  useEffect(() => {
    saveRecentFolders(recentFolders);
  }, [recentFolders]);

  // Hydrate playback progress & file handles from IndexedDB and sync live across browser sessions
  useEffect(() => {
    let active = true;

    const hydrateFromIndexedDb = async () => {
      const [dbMap, handleIds] = await Promise.all([
        loadAllProgressRecords(),
        listSavedFileHandleIds(),
      ]);
      if (!active) return;

      progressHydratedRef.current = true;
      setSavedFileHandleIds(handleIds);

      const { recordsToPushToDb, changed } = mergeResumeRecordMaps(
        fileStoreRef.current.resume,
        dbMap
      );

      if (changed) {
        setFileStore((prev) => {
          const next = mergeResumeRecordMaps(prev.resume, dbMap);
          return next.changed ? { ...prev, resume: next.merged } : prev;
        });
      }

      // Track what IndexedDB already holds so redundant writes are avoided
      for (const [id, rec] of Object.entries(dbMap)) {
        const existingSynced = lastSyncedProgressRef.current[id];
        lastSyncedProgressRef.current[id] =
          mergeResumeRecord(existingSynced, rec) ?? rec;
      }

      if (recordsToPushToDb.length > 0) {
        putProgressRecordsBatch(recordsToPushToDb)
          .then((ok) => {
            if (!ok) return;
            for (const rec of recordsToPushToDb) {
              lastSyncedProgressRef.current[rec.fileId] = rec;
            }
            pruneOldProgressRecords().catch(() => {});
          })
          .catch(() => {});
      } else {
        pruneOldProgressRecords().catch(() => {});
      }
    };

    hydrateFromIndexedDb().catch(() => {
      progressHydratedRef.current = true;
    });

    const unsubscribeSync = subscribeProgressSync((event) => {
      if (!active) return;
      if (event.type === 'upsert') {
        const incoming = event.record;
        lastSyncedProgressRef.current[incoming.fileId] =
          mergeResumeRecord(lastSyncedProgressRef.current[incoming.fileId], incoming) ?? incoming;
        setFileStore((prev) => {
          const merged = mergeResumeRecord(prev.resume[incoming.fileId], incoming);
          if (!merged) return prev;
          return {
            ...prev,
            resume: {
              ...prev.resume,
              [incoming.fileId]: merged,
            },
          };
        });
      } else if (event.type === 'delete') {
        delete lastSyncedProgressRef.current[event.fileId];
        setSavedFileHandleIds((prev) => prev.filter((id) => id !== event.fileId));
        setFileStore((prev) => {
          const nextResume = removeProgressRecordFromMap(prev.resume, event.fileId);
          return nextResume === prev.resume ? prev : { ...prev, resume: nextResume };
        });
      }
    });

    const handleVisibilitySync = () => {
      if (document.visibilityState === 'hidden') {
        controllerRef.current?.flushProgress();
      } else if (document.visibilityState === 'visible') {
        hydrateFromIndexedDb().catch(() => {});
      }
    };

    const handlePageHide = () => {
      controllerRef.current?.flushProgress();
    };

    document.addEventListener('visibilitychange', handleVisibilitySync);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      active = false;
      unsubscribeSync();
      document.removeEventListener('visibilitychange', handleVisibilitySync);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, []);

  // Keep WebGL2 Anime4K present pass synchronized with color, gamma, and Compare bypass
  useEffect(() => {
    controllerRef.current?.setVisualColor(prefs.video.color, compareBypass);
  }, [prefs.video.color, compareBypass]);

  // Lens activation is temporary. Widget visibility is a separate saved preference.
  useEffect(() => {
    setLensActive(false);
    setMagnifierPos(null);
  }, [session?.fileId]);

  const [authNotice, setAuthNotice] = useState('');
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.get('state')?.startsWith('hp-mal-')) return;
    window.history.replaceState(null, '', url.pathname);
    const config = providersRef.current.mal;
    try {
      const pending = JSON.parse(sessionStorage.getItem('hp_mal_auth') || 'null');
      sessionStorage.removeItem('hp_mal_auth');
      setAuthNotice('Connecting MyAnimeList…');
      completeMalAuth(pending, config, url).then(mal => {
        if (providersRef.current.mal !== config) return;
        setProviders(prev => ({ ...prev, mal }));
        setAuthNotice('MyAnimeList connected. Reopen your video to confirm the episode.');
      }).catch(() => setAuthNotice('MyAnimeList could not connect. Check your connector, redirect URL and client ID, then try again.'));
    } catch {
      setAuthNotice('MyAnimeList needs session storage. Allow it and sign in again.');
    }
  }, []);

  // Handle AniList OAuth implicit hash callback safely
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash.includes('access_token=')) return;
    const params = new URLSearchParams(hash);
    const token = params.get('access_token');
    const state = params.get('state');
    const expiresIn = Number(params.get('expires_in') || 0);

    window.history.replaceState(null, '', window.location.pathname + window.location.search);

    let expectedState: string | null = null;
    let expectedOrigin: string | null = null;
    try {
      expectedState = window.sessionStorage.getItem('hp_anilist_oauth_state');
      expectedOrigin = window.sessionStorage.getItem('hp_anilist_oauth_origin');
      window.sessionStorage.removeItem('hp_anilist_oauth_state');
      window.sessionStorage.removeItem('hp_anilist_oauth_origin');
    } catch {
      // Ignore
    }

    if (
      token &&
      expectedState &&
      state === expectedState &&
      expectedOrigin === window.location.origin
    ) {
      setProviders((prev) => ({
        ...prev,
        anilist: {
          ...prev.anilist,
          enabled: true,
          connected: true,
          accessToken: token,
          expiresAt: expiresIn > 0 ? Date.now() + expiresIn * 1000 : undefined,
          lastError: undefined,
        },
      }));
      setAuthNotice('AniList connected. Reopen your video to confirm the episode.');
      announce('Connected AniList account');
    } else {
      setAuthNotice('AniList sign-in could not be verified. Try again from Configure accounts.');
    }
  }, [announce]);

  // Cleanly cancel any active touch gesture and restore temporary speed boost
  const cancelActiveGesture = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const prev = gestureRef.current;
    if (prev.pointerId !== null || prev.lockedKind !== 'none') {
      const result = finishGestureSequence(prev, false);
      if (result.restoreRate !== null) {
        controllerRef.current?.setTemporaryPlaybackRate(null);
      }
      gestureRef.current = createIdleGestureState();
      setActiveGestureHud(null);
    }
  }, []);

  // Track viewport width, fullscreen state, and safe gesture cancellation on resize/blur
  useEffect(() => {
    const onResize = () => {
      setViewportWidth(window.innerWidth);
      cancelActiveGesture();
    };
    const onBlur = () => {
      cancelActiveGesture();
      setIsControlsHovered(false);
      setIsControlsFocused(false);
    };
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
      cancelActiveGesture();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [cancelActiveGesture]);

  // School Mode tab identity
  useEffect(() => {
    const syncTab = () => {
      const hidden = document.visibilityState === 'hidden';
      const identity = resolveEffectiveTabIdentity(prefs.schoolMode, hidden);
      applyTabIdentityToDocument(identity);
    };
    syncTab();
    document.addEventListener('visibilitychange', syncTab);
    return () => document.removeEventListener('visibilitychange', syncTab);
  }, [prefs.schoolMode]);

  // Helper: bump pointer/keyboard interaction & schedule toolbar auto-hide while playing
  const bumpActivity = useCallback(() => {
    setInteractionStamp((n) => n + 1);
    setControlsVisible(true);
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3000);
  }, []);

  const isLocked = lockState.phase !== 'unlocked';

  // Two-Tap Lock control activation (works identically for touch tap, click, and keyboard Shift+L)
  const handleActivateLock = useCallback(() => {
    const now = Date.now();
    setLockState((prev) => {
      const { nextState, unlocked } = activateLockControl(prev, now, UNLOCK_CONFIRM_WINDOW_MS);
      if (lockExpiryTimerRef.current !== null) {
        window.clearTimeout(lockExpiryTimerRef.current);
        lockExpiryTimerRef.current = null;
      }

      if (nextState.phase === 'locked') {
        cancelActiveGesture();
        setActiveMenu(null);
        setSplitCompareActive(false);
        setControlsVisible(false);
        setIsControlsHovered(false);
        setIsControlsFocused(false);
        announce('Player controls locked. Activate lock twice to unlock.');
      } else if (nextState.phase === 'confirm-unlock') {
        announce('Tap again to unlock');
        lockExpiryTimerRef.current = window.setTimeout(() => {
          setLockState((curr) => expireUnlockConfirmation(curr, Date.now()));
        }, UNLOCK_CONFIRM_WINDOW_MS + 30);
      } else if (unlocked) {
        bumpActivity();
        announce('Player controls unlocked');
      }
      return nextState;
    });
  }, [announce, bumpActivity, cancelActiveGesture]);

  const hasOpenOverlay =
    activeMenu !== null ||
    pendingResume !== null ||
    watchConfirmOpen ||
    isScrubbing;

  const effectiveControlsVisible = activeMenu !== 'video' && shouldKeepControlsVisible({
    isLocked,
    isMiniPlayer,
    isPlaying: session?.status === 'playing',
    hasOpenOverlay,
    controlsVisible,
    isControlsHovered,
    isControlsFocused,
  });

  const getVisualizerAnalyser = useCallback(() => controllerRef.current?.getAnalyserNode() ?? null, []);

  // Create single authoritative MediaSessionController once
  useEffect(() => {
    const ctrl = new MediaSessionController({
      onRefreshSurfaces: () => {
        if (ctrl !== controllerRef.current) return;
        flushSync(() => setSurfaceKey(key => key + 1));
        ctrl.attachElements({
          moviCanvas: moviCanvasRef.current,
          nativeVideo: nativeVideoRef.current,
          subtitleLayer: subtitleLayerRef.current,
          anime4kCanvas: anime4kCanvasRef.current,
        });
      },
      onSnapshot: (snap) => {
        setSession(snap);
        if (snap.videoWidth > 0 && snap.videoHeight > 0) {
          setDimensionsReady(true);
        }
      },
      onSaveProgress: (fileId, fileName, fileSize, timeSec, durationSec, sourceKind, sourceUrl) => {
        const thumb = captureFrameThumbnail(
          ctrl.getActiveVideoSource() ?? ctrl.getRawVideoSource(),
          320,
          0.78
        );
        const existing = fileStoreRef.current.resume[fileId];
        const nextRec = createUpdatedResumeRecord(
          fileId,
          fileName,
          fileSize,
          timeSec,
          durationSec
        );
        const updatedRecord: ResumeRecord = {
          ...nextRec,
          thumbnailDataUrl: thumb ?? existing?.thumbnailDataUrl,
          lastCapturedAtSec: thumb ? timeSec : existing?.lastCapturedAtSec,
          sourceKind: sourceKind ?? existing?.sourceKind ?? 'file',
          sourceUrl: sourceUrl ?? existing?.sourceUrl,
        };

        setFileStore((prev) => ({
          ...prev,
          resume: {
            ...prev.resume,
            [fileId]: mergeResumeRecord(prev.resume[fileId], updatedRecord) ?? updatedRecord,
          },
        }));

        if (
          shouldPersistProgressUpdate(lastSyncedProgressRef.current[fileId], updatedRecord, {
            force: Boolean(updatedRecord.completed),
          })
        ) {
          lastSyncedProgressRef.current[fileId] = updatedRecord;
          putProgressRecord(updatedRecord).catch(() => {});
          broadcastProgressUpsert(updatedRecord);
        }
      },
      onMediaReady: ({ fileId, fileName, audioTracks, subtitleTracks }) => {
        const curPrefs = prefsRef.current;
        const curStore = fileStoreRef.current;

        // 1. Apply preferred audio track without switching to commentary
        const bestAudio = pickPreferredAudioTrack(
          audioTracks,
          curPrefs.audio.preferredLanguage
        );
        if (bestAudio && !bestAudio.active) {
          ctrl.selectAudioTrack(bestAudio.id).catch(() => {});
        }

        // 2. Resolve initial subtitle track & missing-subtitle auto-picker rule
        const subResolution = resolveInitialSubtitleSelection(
          subtitleTracks,
          curPrefs.subtitles
        );
        if (subResolution.nextPreference !== curPrefs.subtitles) {
          setPrefs((p) => ({ ...p, subtitles: subResolution.nextPreference }));
        }
        if (subResolution.selectedTrack) {
          const offsetKey = `${fileId}::${subResolution.selectedTrack.id}`;
          const savedOffset = curStore.subtitleOffsetsMs[offsetKey] ?? 0;
          ctrl
            .selectSubtitleTrack(subResolution.selectedTrack.id, savedOffset)
            .catch(() => {});
        } else {
          ctrl.selectSubtitleTrack(null, 0).catch(() => {});
        }

        // 3. Apply saved Anime4K WebGL2 mode if opted in and supported
        const requested = pendingContinueSeekRef.current;
        const pendingContinue = !requested?.fileId || requested.fileId === fileId ? requested : null;
        pendingContinueSeekRef.current = null;
        const safeMode = Boolean(pendingContinue?.safeMode);
        ctrl.setVisualColor(curPrefs.video.color, safeMode);
        setCompareBypass(safeMode);
        if (!safeMode && curPrefs.video.anime4kMode !== 'off' && webgl2Supported) {
          ctrl
            .setAnime4KConfig(curPrefs.video.anime4kMode, curPrefs.video.anime4kQuality)
            .catch(() => {});
        }

        // 4. Parse filename locally for non-blocking anime suggestion
        const parsed = parseMediaFilename(fileName);
        setParsedFilename(parsed);
        setAnimeSuggestionDismissed(false);
        setAnimeSearchResults([]);
        setAnimeSearchError(null);

        // 5. If launched from Continue Watching re-import modal, jump straight to the saved spot
        if (pendingContinue && (pendingContinue.positionSec > 0.5 || pendingContinue.fileId)) {
          setPendingResume(null);
          setPendingAutoSubtitlePicker(false);
          ctrl
            .seek(pendingContinue.positionSec)
            .then(() => ctrl.play())
            .catch(() => {});
          return;
        }

        // 6. Sequenced blocking prompts: Resume FIRST, then Missing Subtitle Picker
        const applyResumeDecision = (existingResume: ResumeRecord | undefined) => {
          if (existingResume && shouldOfferResume(existingResume)) {
            setPendingResume(existingResume);
            setPendingAutoSubtitlePicker(subResolution.shouldOpenPicker);
          } else {
            setPendingResume(null);
            if (subResolution.shouldOpenPicker) {
              setSubtitleAutoOpened(true);
              setSubtitleMenuView('tracks');
              setActiveMenu('subtitles');
              setPendingAutoSubtitlePicker(false);
            } else {
              setPendingAutoSubtitlePicker(false);
            }
            ctrl.play().catch(() => {});
          }
        };

        const existingResume = curStore.resume[fileId];
        if (existingResume || progressHydratedRef.current) {
          applyResumeDecision(existingResume);
        } else {
          // Guard against ultra-fast file open before startup IndexedDB hydration finishes
          loadProgressRecord(fileId)
            .then((dbRec) => {
              if (ctrl.getSnapshot().fileId !== fileId) return;
              const resolved =
                mergeResumeRecord(fileStoreRef.current.resume[fileId], dbRec ?? undefined) ??
                dbRec ??
                undefined;
              if (resolved) {
                setFileStore((prev) => ({
                  ...prev,
                  resume: {
                    ...prev.resume,
                    [fileId]: mergeResumeRecord(prev.resume[fileId], resolved) ?? resolved,
                  },
                }));
              }
              applyResumeDecision(resolved);
            })
            .catch(() => {
              if (ctrl.getSnapshot().fileId !== fileId) return;
              applyResumeDecision(fileStoreRef.current.resume[fileId]);
            });
        }
      },
      onEnded: (_seq, fileId) => {
        // 1. If an A–B segment loop reaches EOF, wrap seamlessly back to A
        const activeLoop = abLoopRef.current;
        if (activeLoop.startSec !== null && activeLoop.endSec !== null) {
          abLoopLastWrapAtRef.current = Date.now();
          ctrl
            .seek(activeLoop.startSec)
            .then(() => ctrl.play())
            .catch(() => {});
          return;
        }

        // 1b. If Sleep Timer is set to End of Episode, pause or stop to Home cleanly without auto-advancing
        if (sleepTimerRef.current.mode === 'end-of-episode') {
          const endAction = normalizeSleepAction(sleepTimerRef.current.action);
          setSleepTimer((prev) =>
            createOffSleepTimer({ action: prev.action, fadeAudio: prev.fadeAudio })
          );
          if (endAction === 'stop-home') {
            setIsMiniPlayer(false);
            setIsFullWindow(false);
            setSplitCompareActive(false);
            setActiveMenu(null);
            ctrl.closeSession().catch(() => {});
            announce('Sleep timer stopped playback and returned to Home at the end of this episode.');
          } else {
            flashHud('pause', 'Sleep timer ended');
            announce('Sleep timer paused playback at the end of this episode.');
          }
          return;
        }

        // 2. If single-video repeat is active, restart from 0:00 cleanly
        if (repeatVideoRef.current) {
          ctrl
            .seek(0)
            .then(() => ctrl.play())
            .catch(() => {});
          return;
        }

        // 3. Check anime watch confirmation prompt first
        const curProviders = providersRef.current;
        const anyEnabled = curProviders.anilist.enabled || curProviders.mal.enabled;
        const record = fileStoreRef.current.tracking[fileId];
        const watchPromptWillOpen = shouldPromptWatchedOnEnded(record, anyEnabled);
        if (watchPromptWillOpen) {
          setSkipWarning(null);
          setWatchConfirmOpen(true);
        }

        // 4. Offer non-intrusive Up Next episode auto-advance countdown for multi-episode queues
        const upNext = resolveUpNextEpisode(
          episodeQueueRef.current,
          currentEpisodeIndexRef.current,
          {
            repeatVideo: repeatVideoRef.current,
            abLoopActive: getAbLoopPhase(activeLoop) === 'active',
            watchPromptBlocking: watchPromptWillOpen,
          }
        );
        if (upNext) {
          setUpNextState({
            nextIndex: upNext.nextIndex,
            item: upNext.item,
            secondsRemaining: 5,
            totalSeconds: 5,
          });
        }
      },
    });

    controllerRef.current = ctrl;
    ctrl.attachElements({
      moviCanvas: moviCanvasRef.current,
      nativeVideo: nativeVideoRef.current,
      subtitleLayer: subtitleLayerRef.current,
      anime4kCanvas: anime4kCanvasRef.current,
    });
    setSession(ctrl.getSnapshot());

    return () => {
      ctrl.destroy().catch(() => {});
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setSubtitleAppearance(prefs.subtitles.appearance);
  }, [prefs.subtitles.appearance]);

  useEffect(() => {
    const ctrl = controllerRef.current;
    ctrl?.setSpeechBoost(prefs.audio.speechBoost);
    if (ctrl && session?.fileId && ctrl.getSnapshot().status !== 'opening') ctrl.setAudioDynamics(prefs.audio.volumeBoostPct, prefs.audio.loudnessMode);
  }, [prefs.audio.speechBoost, prefs.audio.volumeBoostPct, prefs.audio.loudnessMode, session?.fileId]);

  // Keep DOM refs attached whenever layout renders the media stage
  useEffect(() => {
    controllerRef.current?.attachElements({
      moviCanvas: moviCanvasRef.current,
      nativeVideo: nativeVideoRef.current,
      subtitleLayer: subtitleLayerRef.current,
      anime4kCanvas: anime4kCanvasRef.current,
    });
  }, [session?.status]);

  // Dispose offscreen thumbnail sampler on unmount
  useEffect(() => {
    return () => {
      thumbnailSampler.destroy();
    };
  }, [thumbnailSampler]);

  // Clear thumbnail sampler when returning to idle stage
  useEffect(() => {
    if (!session || session.status === 'idle') {
      thumbnailSampler.attachFile(null);
    }
  }, [session?.status, thumbnailSampler]);

  // Opportunistically cache played frames into thumbnail sampler (benefits WASM MKV streams too)
  useEffect(() => {
    if (!session || session.status !== 'playing' || !dimensionsReady) return;
    const timer = window.setInterval(() => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap || snap.status !== 'playing' || snap.duration <= 0) return;
      thumbnailSampler.recordLiveFrame(
        snap.currentTime,
        snap.duration,
        ctrl.getActiveVideoSource() ?? ctrl.getRawVideoSource()
      );
    }, 2500);
    return () => window.clearInterval(timer);
  }, [session?.sessionId, session?.status, dimensionsReady, thumbnailSampler]);

  // Reset automated intro detector whenever media session changes
  useEffect(() => {
    introDetectorRef.current = createIntroDetectorState();
    setAutoSkipSuggestion(null);
  }, [session?.sessionId]);

  // Capture an initial Recently Watched thumbnail + resume entry soon after playback starts
  useEffect(() => {
    const fileId = session?.fileId;
    if (
      !fileId ||
      !dimensionsReady ||
      (session.status !== 'playing' && session.status !== 'paused')
    ) {
      return;
    }
    if (fileStoreRef.current.resume[fileId]?.thumbnailDataUrl) return;

    const timer = window.setTimeout(() => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap || snap.fileId !== fileId) return;
      const thumb = captureFrameThumbnail(
        ctrl.getActiveVideoSource() ?? ctrl.getRawVideoSource(),
        240,
        0.72
      );
      if (!thumb) return;
      setFileStore((prev) => {
        const existing = prev.resume[fileId];
        const base =
          existing ??
          createUpdatedResumeRecord(
            fileId,
            snap.fileName,
            snap.diagnostics.fileSizeBytes,
            snap.currentTime,
            snap.duration
          );
        return {
          ...prev,
          resume: {
            ...prev.resume,
            [fileId]: { ...base, thumbnailDataUrl: thumb },
          },
        };
      });
    }, 1100);

    return () => window.clearTimeout(timer);
  }, [session?.fileId, session?.status, dimensionsReady]);

  // Lightweight 4Hz transition detector (black frames / audio drops) for Automated Skip Intro (+90s)
  const hasExplicitIntroChapter = useMemo(
    () => Boolean(session?.skipCues.some((c) => c.kind === 'intro')),
    [session?.skipCues]
  );

  useEffect(() => {
    if (
      !prefs.video.autoSkipIntroDetection ||
      !session ||
      session.status !== 'playing' ||
      isMiniPlayer ||
      isLocked ||
      hasExplicitIntroChapter
    ) {
      if (!prefs.video.autoSkipIntroDetection || hasExplicitIntroChapter) {
        setAutoSkipSuggestion(null);
      }
      return;
    }

    const SAMPLE_W = 32;
    const SAMPLE_H = 18;
    if (!introSampleCanvasRef.current && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = SAMPLE_W;
      c.height = SAMPLE_H;
      introSampleCanvasRef.current = c;
    }

    const timer = window.setInterval(() => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap || snap.status !== 'playing' || document.hidden) return;

      const rawSrc = ctrl.getRawVideoSource();
      const sampleCanvas = introSampleCanvasRef.current;
      if (!rawSrc || !sampleCanvas) return;

      let meanLuma: number | null = null;
      try {
        const isVideo = rawSrc instanceof HTMLVideoElement;
        const sw = isVideo ? rawSrc.videoWidth : rawSrc.width;
        const sh = isVideo ? rawSrc.videoHeight : rawSrc.height;
        if (sw > 0 && sh > 0 && (!isVideo || rawSrc.readyState >= 2)) {
          const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(rawSrc, 0, 0, sw, sh, 0, 0, SAMPLE_W, SAMPLE_H);
            const img = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
            meanLuma = computeMeanFrameLuma(img.data);
          }
        }
      } catch {
        meanLuma = null;
      }

      if (meanLuma === null) return;

      let audioRms: number | null = null;
      const analyser = ctrl.getAnalyserNode();
      if (analyser) {
        if (!introAudioBufRef.current || introAudioBufRef.current.length !== analyser.fftSize) {
          introAudioBufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        }
        analyser.getByteTimeDomainData(introAudioBufRef.current);
        audioRms = computeTimeDomainRms(introAudioBufRef.current);
      }

      const prevSuggestion = introDetectorRef.current.activeSuggestion;
      const next = evaluateIntroTransitionSample(introDetectorRef.current, {
        timeSec: snap.currentTime,
        durationSec: snap.duration,
        meanLuma,
        audioRms,
      });
      introDetectorRef.current = next;

      if (
        prevSuggestion?.detectedAtSec !== next.activeSuggestion?.detectedAtSec ||
        Boolean(prevSuggestion) !== Boolean(next.activeSuggestion)
      ) {
        setAutoSkipSuggestion(next.activeSuggestion);
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [
    prefs.video.autoSkipIntroDetection,
    session?.sessionId,
    session?.status,
    isMiniPlayer,
    isLocked,
    hasExplicitIntroChapter,
  ]);

  const attachExternalSubtitleFiles = useCallback(
    async (subFiles: File[], announceFeedback = true) => {
      const ctrl = controllerRef.current;
      if (!ctrl || subFiles.length === 0) return 0;

      let addedCount = 0;
      let primaryTrackId: string | null = null;
      let primaryName = subFiles[0].name;

      for (const subFile of subFiles) {
        try {
          const track = await ctrl.addExternalSubtitleFile(subFile);
          addedCount += 1;
          if (!primaryTrackId) {
            primaryTrackId = track.id;
            primaryName = track.fileName || subFile.name;
          }
        } catch {
          // Skip unreadable individual subtitle files cleanly
        }
      }

      if (addedCount > 1 && primaryTrackId) {
        await ctrl.selectSubtitleTrack(primaryTrackId, 0).catch(() => {});
      }

      if (addedCount > 0 && announceFeedback) {
        const shortName =
          primaryName.length > 34 ? `${primaryName.slice(0, 31)}…` : primaryName;
        const badgeText =
          addedCount === 1
            ? `Subtitles · ${shortName}`
            : `Loaded ${addedCount} subtitle tracks`;
        flashHud('subtitles', badgeText);
        announce(
          addedCount === 1
            ? `Loaded external subtitles ${primaryName}`
            : `Loaded ${addedCount} external subtitle tracks`
        );
      }

      return addedCount;
    },
    [flashHud, announce]
  );

  const handleOpenFile = useCallback(
    async (
      file: File,
      options?: {
        keepQueue?: boolean;
        episodeIndex?: number;
        fileHandle?: FileSystemFileHandle;
        companionSubtitles?: File[];
        relativePath?: string;
      }
    ) => {
      cancelActiveGesture();
      setMagnifierPos(null);
      setCompareBypass(false);
      setIsMiniPlayer(false);
      setLockState(createUnlockedState());
      setPendingResume(null);
      setPendingAutoSubtitlePicker(false);
      setSubtitleAutoOpened(false);
      setWatchConfirmOpen(false);
      setSkipWarning(null);
      setActiveMenu(null);
      setDimensionsReady(false);
      setHomeFolderNotice(null);
      setAbLoop(EMPTY_AB_LOOP);
      setUpNextState(null);

      if (!options?.keepQueue) {
        setEpisodeQueue([]);
        setCurrentEpisodeIndex(-1);
        setActiveFolderId(null);
        setActiveFolderLabel('');
        setIsTemporaryPlaylist(false);
        if (!options?.companionSubtitles?.length) {
          sidecarSubtitlesRef.current.clear();
        }
      } else if (typeof options.episodeIndex === 'number') {
        setCurrentEpisodeIndex(options.episodeIndex);
      }

      if (options?.fileHandle) {
        const handleToPersist = options.fileHandle;
        computeFileFingerprint(file)
          .then((fid) =>
            saveFileHandle(fid, handleToPersist).then((ok) => {
              if (ok) {
                setSavedFileHandleIds((prev) => (prev.includes(fid) ? prev : [...prev, fid]));
              }
            })
          )
          .catch(() => {});
      }

      const curPrefs = prefsRef.current;
      // Safari can preload a second copy of the episode just to generate seek previews.
      // Keep the live thumbnail cache without the extra decoder on iPad and for MKV.
      thumbnailSampler.attachFile(appleMobile || /\.mkv$/i.test(file.name) || pendingContinueSeekRef.current?.safeMode ? null : file);
      await controllerRef.current?.openFile(file, {
        initialVolume: curPrefs.audio.volume,
        initialMuted: curPrefs.audio.muted,
        initialRate: curPrefs.video.playbackRate,
        initialEq: curPrefs.audio.eq,
        initialVolumeBoostPct: curPrefs.audio.volumeBoostPct,
        initialLoudnessMode: curPrefs.audio.loudnessMode,
        initialLibass: curPrefs.subtitles.libassEnabled,
      });

      const companionSubs =
        options?.companionSubtitles && options.companionSubtitles.length > 0
          ? options.companionSubtitles
          : (options?.relativePath
              ? sidecarSubtitlesRef.current.get(getLocalFileSidecarKey(file, options.relativePath))
              : undefined) ?? sidecarSubtitlesRef.current.get(getLocalFileSidecarKey(file));
      const snapAfterOpen = controllerRef.current?.getSnapshot();
      if (
        companionSubs &&
        companionSubs.length > 0 &&
        snapAfterOpen &&
        snapAfterOpen.status !== 'idle' &&
        snapAfterOpen.status !== 'error'
      ) {
        await attachExternalSubtitleFiles(companionSubs, true);
      }

      bumpActivity();
    },
    [bumpActivity, cancelActiveGesture, thumbnailSampler, attachExternalSubtitleFiles]
  );

  // Ingest a folder or multi-file import into a naturally sorted episode queue & Recent Folders
  const ingestEpisodeEntries = useCallback(
    async (
      entries: RawFolderFileEntry[],
      sourceKind: RecentFolderRecord['sourceKind'],
      explicitLabel?: string,
      dirHandle?: FileSystemDirectoryHandle,
      reconnectTarget?: RecentFolderRecord | null,
      explicitSubtitleEntries: RawFolderFileEntry[] = [],
      resume?: { file: File; record: ResumeRecord; safeMode: boolean }
    ) => {
      const sorted = buildSortedEpisodeQueue(entries);
      if (sorted.length === 0) {
        setHomeFolderNotice('No playable video files (.mkv, .mp4, .webm, .mov) were found in that selection.');
        return;
      }

      const inlineSubtitles = entries.filter((entry) =>
        isExternalSubtitleFilename(entry.file.name)
      );
      const allSubtitleEntries =
        explicitSubtitleEntries.length > 0 || inlineSubtitles.length > 0
          ? [...explicitSubtitleEntries, ...inlineSubtitles]
          : [];

      const resumeIndex = resume ? sorted.findIndex(item => item.file === resume.file) : -1;
      if (resume && resumeIndex < 0) throw new Error('Select the folder containing the saved video.');
      // A targeted reimport has already verified the episode. Avoid reading every
      // other file just to build the queue, especially with cloud-backed folders.
      const enriched: EpisodeQueueItem[] = await Promise.all(
        sorted.map(async (item, idx) => {
          let fileId: string | undefined;
          if (resume) {
            if (idx === resumeIndex) fileId = resume.record.fileId;
          } else if (idx < 60) {
            try {
              fileId = await computeFileFingerprint(item.file);
            } catch {
              fileId = undefined;
            }
          }
          return { ...item, fileId };
        })
      );

      // Conservative matching if reconnecting/reimporting a recent folder
      let startIdx = Math.max(0, resumeIndex);
      let matchNote: string | null = null;
      if (reconnectTarget) {
        let matchedCount = 0;
        let lastPlayedMatchedIdx = -1;
        for (let i = 0; i < enriched.length; i++) {
          const item = enriched[i];
          const matched = matchReimportedFileConservatively(
            {
              fileName: item.fileName,
              relativePath: item.relativePath,
              fileSize: item.fileSize,
              fileId: item.fileId,
            },
            reconnectTarget.files
          );
          if (matched) {
            matchedCount += 1;
            if (
              (reconnectTarget.lastPlayedFileId &&
                matched.fileId &&
                matched.fileId === reconnectTarget.lastPlayedFileId) ||
              (reconnectTarget.lastPlayedRelativePath &&
                matched.relativePath === reconnectTarget.lastPlayedRelativePath) ||
              (reconnectTarget.lastPlayedFileName &&
                matched.fileName === reconnectTarget.lastPlayedFileName)
            ) {
              lastPlayedMatchedIdx = i;
            }
          }
        }
        if (lastPlayedMatchedIdx >= 0) {
          startIdx = lastPlayedMatchedIdx;
        }
        if (matchedCount === 0) {
          matchNote =
            'Selected files did not match the previously saved folder contents by size/fingerprint, so previous folder resume state was kept separate.';
        }
      }

      const label = inferFolderLabel(entries, explicitLabel || reconnectTarget?.label);
      // Repeated recovery should not fill Recent Folders with copies. Only reuse
      // an input folder with the same paths, sizes and a verified episode.
      const previousFolder = resume && enriched.length <= 120
        ? recentFolders.find(folder =>
            folder.sourceKind === 'input' && folder.label === label && folder.fileCount === enriched.length &&
            folder.files[resumeIndex]?.fileId === resume.record.fileId &&
            enriched.every((ep, i) => ep.relativePath === folder.files[i]?.relativePath && ep.fileSize === folder.files[i]?.fileSize))
        : undefined;
      const folderId =
        reconnectTarget?.id || previousFolder?.id || `folder:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`;

      let savedHandle = false;
      if (dirHandle) {
        savedHandle = await saveDirectoryHandle(folderId, dirHandle);
      }

      const record: RecentFolderRecord = {
        id: folderId,
        label,
        sourceKind,
        hasPersistentHandle: savedHandle,
        fileCount: enriched.length,
        lastPlayedRelativePath: enriched[startIdx].relativePath,
        lastPlayedFileName: enriched[startIdx].fileName,
        lastPlayedFileId: enriched[startIdx].fileId,
        files: enriched.slice(0, 120).map((it) => ({
          relativePath: it.relativePath,
          fileName: it.fileName,
          fileSize: it.fileSize,
          lastModified: it.file.lastModified,
          fileId: it.fileId,
          displayLabel: it.displayLabel,
          episodeBadge: it.episodeBadge,
        })),
        updatedAt: Date.now(),
      };

      setRecentFolders((prev) => [record, ...prev.filter((f) => f.id !== folderId)].slice(0, 12));
      const companionMap = resolveCompanionSubtitlesForFolder(enriched, allSubtitleEntries);
      sidecarSubtitlesRef.current = companionMap;
      setEpisodeQueue(enriched);
      setIsTemporaryPlaylist(false);
      setActiveFolderId(folderId);
      setActiveFolderLabel(label);
      setCurrentEpisodeIndex(startIdx);
      pendingReconnectFolderRef.current = null;

      if (resume) {
        pendingContinueSeekRef.current = {
          positionSec: resume.record.completed ? 0 : resume.record.positionSec,
          fileId: resume.record.fileId,
          safeMode: resume.safeMode,
        };
      }
      await handleOpenFile(enriched[startIdx].file, {
        keepQueue: true,
        episodeIndex: startIdx,
        fileHandle: enriched[startIdx].fileHandle,
        relativePath: enriched[startIdx].relativePath,
        companionSubtitles: companionMap.get(
          getLocalFileSidecarKey(enriched[startIdx].file, enriched[startIdx].relativePath)
        ),
      });
      const seasonSummary = groupEpisodesBySeason(enriched);
      if (matchNote) {
        flashPipNote(matchNote);
      } else if (seasonSummary.hasSeasonGroups && seasonSummary.groups.length > 1) {
        const msg = `Grouped ${formatSeasonQueueSummary(seasonSummary, enriched.length)}`;
        flashPipNote(msg);
        announce(msg);
      }
    },
    [handleOpenFile, flashPipNote, announce, recentFolders]
  );

  const handleRemoveFromTempPlaylist = useCallback(
    (removeIdx: number) => {
      const { nextQueue, nextCurrentIndex, removedActive } = removeEpisodeFromQueue(
        episodeQueue,
        removeIdx,
        currentEpisodeIndex
      );
      setEpisodeQueue(nextQueue);
      setCurrentEpisodeIndex(nextCurrentIndex);
      if (nextQueue.length === 0) {
        setIsTemporaryPlaylist(false);
        setActiveFolderLabel('');
        setActiveMenu(null);
        return;
      }
      setActiveFolderLabel((prev) =>
        prev.includes('Temporary Playlist')
          ? `Temporary Playlist (${nextQueue.length})`
          : prev
      );
      if (removedActive && nextCurrentIndex >= 0 && nextQueue[nextCurrentIndex]) {
        handleOpenFile(nextQueue[nextCurrentIndex].file, {
          keepQueue: true,
          episodeIndex: nextCurrentIndex,
        }).catch(() => {});
      }
    },
    [episodeQueue, currentEpisodeIndex, handleOpenFile]
  );

  const handleClearTempPlaylist = useCallback(() => {
    setEpisodeQueue([]);
    setCurrentEpisodeIndex(-1);
    setIsTemporaryPlaylist(false);
    setActiveFolderId(null);
    setActiveFolderLabel('');
    setActiveMenu(null);
    announce('Cleared temporary playlist');
  }, [announce]);

  const handleToggleEpisodeWatched = useCallback(
    (episode: EpisodeQueueItem) => {
      if (!episode.fileId) return;
      const existing = fileStoreRef.current.resume[episode.fileId];
      const { nextRecord, markedWatched } = toggleEpisodeWatchedRecord(existing, {
        fileId: episode.fileId,
        fileName: episode.fileName,
        fileSize: episode.fileSize,
      });
      setFileStore((prev) => ({
        ...prev,
        resume: {
          ...prev.resume,
          [episode.fileId!]: nextRecord,
        },
      }));
      lastSyncedProgressRef.current[episode.fileId] = nextRecord;
      putProgressRecord(nextRecord).catch(() => {});
      broadcastProgressUpsert(nextRecord);
      announce(
        markedWatched
          ? `Marked ${episode.displayLabel} as watched`
          : `Marked ${episode.displayLabel} as unwatched`
      );
    },
    [announce]
  );

  const handleSelectEpisode = useCallback(
    async (index: number) => {
      const ep = episodeQueue[index];
      if (!ep) return;
      if (activeFolderId) {
        setRecentFolders((prev) =>
          prev.map((f) =>
            f.id === activeFolderId
              ? {
                  ...f,
                  lastPlayedRelativePath: ep.relativePath,
                  lastPlayedFileName: ep.fileName,
                  lastPlayedFileId: ep.fileId,
                  updatedAt: Date.now(),
                }
              : f
          )
        );
      }
      await handleOpenFile(ep.file, {
        keepQueue: true,
        episodeIndex: index,
        fileHandle: ep.fileHandle,
        relativePath: ep.relativePath,
      });
    },
    [episodeQueue, activeFolderId, handleOpenFile]
  );

  const handleReimport = async (
    files: File[], record: ResumeRecord, folder: boolean, signal: AbortSignal
  ) => {
    const local = !record.sourceKind || record.sourceKind === 'file';
    const file = local ? await findResumeFile(files, record, signal) : files[0];
    if (signal.aborted) return;
    if (!file) {
      throw new Error(folder
        ? `Couldn't find “${record.fileName}” here. Choose its season folder or a parent folder. Your progress is saved.`
        : 'This file does not match the saved episode. Try its folder instead.');
    }
    if (!isPlayableVideoFilename(file.name) && !file.type.startsWith('video/') && !/\.torrent$/i.test(file.name)) {
      throw new Error('Choose a video file.');
    }
    const safeMode = reloadTarget?.fileId === record.fileId;
    setReloadTarget(null);
    setContinueCarouselOpen(false);
    pendingReconnectFolderRef.current = null;
    if (folder) {
      const entries = files.map(f => ({ file: f, relativePath: f.webkitRelativePath || f.name }));
      await ingestEpisodeEntries(entries, 'input', undefined, undefined, null, [], { file, record, safeMode });
    } else if (/\.torrent$/i.test(file.name)) {
      await handleOpenTorrentFile(file);
    } else {
      pendingContinueSeekRef.current = {
        fileId: local ? record.fileId : undefined,
        positionSec: record.completed ? 0 : record.positionSec,
        safeMode,
      };
      await handleOpenFile(file);
    }
  };

  const handleOpenFolderClick = useCallback(async () => {
    setHomeFolderNotice(null);
    if (supportsDirectoryPicker()) {
      try {
        const picked = await pickLocalDirectory();
        if (!picked) return; // User canceled cleanly
        await ingestEpisodeEntries(
          picked.entries,
          'handle',
          picked.handle.name,
          picked.handle,
          pendingReconnectFolderRef.current,
          picked.subtitleEntries
        );
        return;
      } catch {
        // Fallback to standard webkitdirectory input (e.g. inside iframe / Safari)
      }
    }
    folderInputRef.current?.click();
  }, [ingestEpisodeEntries]);

  const handleImportMultipleClick = useCallback(() => {
    setHomeFolderNotice(null);
    multiFileInputRef.current?.click();
  }, []);

  const handleOpenRecentFolder = useCallback(
    async (folder: RecentFolderRecord) => {
      setHomeFolderNotice(null);
      if (folder.hasPersistentHandle) {
        const handle = await loadDirectoryHandle(folder.id);
        if (handle) {
          const perm = await ensureDirectoryReadPermission(handle, true);
          if (perm === 'granted') {
            const { videoEntries, subtitleEntries } =
              await readFolderMediaEntriesFromDirectoryHandle(handle);
            if (videoEntries.length > 0) {
              await ingestEpisodeEntries(
                videoEntries,
                'handle',
                handle.name,
                handle,
                folder,
                subtitleEntries
              );
              return;
            }
          }
        }
        setHomeFolderNotice(
          `Permission to "${folder.label}" expired or the folder moved. Re-select the folder or files below to reconnect.`
        );
      } else {
        setHomeFolderNotice(
          `Select "${folder.label}" again to restore playback access (browsers require re-importing local files after reload).`
        );
      }

      pendingReconnectFolderRef.current = folder;
      if (folder.sourceKind === 'multi-file') {
        multiFileInputRef.current?.click();
      } else {
        handleOpenFolderClick();
      }
    },
    [ingestEpisodeEntries, handleOpenFolderClick]
  );

  const handleRemoveRecentFolder = useCallback((folderId: string) => {
    setRecentFolders((prev) => prev.filter((f) => f.id !== folderId));
    deleteDirectoryHandle(folderId).catch(() => {});
    if (activeFolderId === folderId) {
      setActiveFolderId(null);
    }
  }, [activeFolderId]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Recently Watched handlers (last 5 videos from local resume store)
  const recentlyWatched = useMemo(
    () => reloadTarget
      ? [...selectRecentlyWatched({ [reloadTarget.fileId]: reloadTarget }),
          ...selectRecentlyWatched(fileStore.resume, 5).filter(item => item.record.fileId !== reloadTarget.fileId)].slice(0, 5)
      : selectRecentlyWatched(fileStore.resume, 5),
    [fileStore.resume, reloadTarget]
  );

  // FileIds ready for instant 1-click resume (loaded in active queue, mini-player, or saved IndexedDB file handle)
  const readyContinueFileIds = useMemo(() => {
    const ids = new Set<string>(savedFileHandleIds);
    if (session?.fileId && isMiniPlayer) {
      ids.add(session.fileId);
    }
    for (const ep of episodeQueue) {
      if (ep.fileId) ids.add(ep.fileId);
    }
    return ids;
  }, [session?.fileId, isMiniPlayer, episodeQueue, savedFileHandleIds]);

  const tryResumeSavedFileHandle = useCallback(
    async (record: ResumeRecord): Promise<boolean> => {
      if (!savedFileHandleIdsRef.current.includes(record.fileId)) return false;
      const handle = await loadFileHandle(record.fileId);
      if (!handle) {
        setSavedFileHandleIds((prev) => prev.filter((id) => id !== record.fileId));
        return false;
      }
      const permission = await ensureFileHandleReadPermission(handle, true);
      if (permission !== 'granted') {
        setHomeFolderNotice(
          `Permission to reopen "${record.fileName}" was not granted. Pick or drop the file below to resume at ${formatTime(record.positionSec)}.`
        );
        return false;
      }
      try {
        const file = await handle.getFile();
        if (record.positionSec > 0.5 && !record.completed) {
          pendingContinueSeekRef.current = { positionSec: record.positionSec, fileId: record.fileId };
        }
        await handleOpenFile(file, { fileHandle: handle });
        return true;
      } catch {
        setHomeFolderNotice(
          `"${record.fileName}" could not be read from its saved location. Re-select it to resume at ${formatTime(record.positionSec)}.`
        );
        return false;
      }
    },
    [handleOpenFile]
  );

  const handleJumpInstantContinueItem = useCallback(
    async (item: RecentlyWatchedItem) => {
      const { record } = item;
      setContinueCarouselOpen(false);
      if (session && session.fileId === record.fileId && isMiniPlayer) {
        setIsMiniPlayer(false);
        bumpActivity();
        return;
      }
      const queueIdx = episodeQueue.findIndex(
        (ep) =>
          ep.fileId === record.fileId
      );
      if (queueIdx >= 0) {
        if (record.positionSec > 0.5 && !record.completed) {
          pendingContinueSeekRef.current = { positionSec: record.positionSec, fileId: record.fileId };
        }
        handleSelectEpisode(queueIdx);
        return;
      }
      const resumedViaHandle = await tryResumeSavedFileHandle(record);
      if (!resumedViaHandle) {
        setContinueCarouselInitialId(record.fileId);
        setContinueCarouselOpen(true);
      }
    },
    [session, isMiniPlayer, bumpActivity, episodeQueue, handleSelectEpisode, tryResumeSavedFileHandle]
  );

  const handleOpenRecentlyWatched = useCallback(
    (item: RecentlyWatchedItem) => {
      const { record } = item;
      // 1. If the currently active mini-player session IS this file, expand it immediately
      if (session && session.fileId === record.fileId && isMiniPlayer) {
        setIsMiniPlayer(false);
        bumpActivity();
        return;
      }
      // 2. If this file is already loaded in the current episode queue, play it right away at saved spot
      const queueIdx = episodeQueue.findIndex(
        (ep) =>
          ep.fileId === record.fileId
      );
      if (queueIdx >= 0) {
        if (record.positionSec > 0.5 && !record.completed) {
          pendingContinueSeekRef.current = { positionSec: record.positionSec, fileId: record.fileId };
        }
        handleSelectEpisode(queueIdx);
        return;
      }
      // 3. If a persistent IndexedDB FileSystemFileHandle exists, resume straight back in 1 click
      if (savedFileHandleIdsRef.current.includes(record.fileId)) {
        tryResumeSavedFileHandle(record)
          .then((ok) => {
            if (!ok) {
              setContinueCarouselInitialId(record.fileId);
              setContinueCarouselOpen(true);
            }
          })
          .catch(() => {
            setContinueCarouselInitialId(record.fileId);
            setContinueCarouselOpen(true);
          });
        return;
      }
      // 4. Open the 5-video Continue Watching Carousel Modal focused on this video
      setContinueCarouselInitialId(record.fileId);
      setContinueCarouselOpen(true);
    },
    [session, isMiniPlayer, bumpActivity, episodeQueue, handleSelectEpisode, tryResumeSavedFileHandle]
  );

  const handleOpenUrlStream = useCallback(
    async (
      url: string,
      options?: {
        displayName?: string;
        fileId?: string;
        sourceKind?: 'url' | 'magnet';
        sourceUrl?: string;
        resumeAtSec?: number;
      }
    ) => {
      cancelActiveGesture();
      setMagnifierPos(null);
      setCompareBypass(false);
      setIsMiniPlayer(false);
      setLockState(createUnlockedState());
      setPendingResume(null);
      setPendingAutoSubtitlePicker(false);
      setSubtitleAutoOpened(false);
      setWatchConfirmOpen(false);
      setSkipWarning(null);
      setActiveMenu(null);
      setDimensionsReady(false);
      setHomeFolderNotice(null);
      setHomeLinkError(null);
      setInspectedMagnet(null);
      setContinueCarouselOpen(false);
      setEpisodeQueue([]);
      setCurrentEpisodeIndex(-1);
      setActiveFolderId(null);
      setActiveFolderLabel('');
      setIsTemporaryPlaylist(false);
      setAbLoop(EMPTY_AB_LOOP);
      setUpNextState(null);

      if (options?.resumeAtSec && options.resumeAtSec > 0.5) {
        pendingContinueSeekRef.current = { positionSec: options.resumeAtSec };
      }

      const curPrefs = prefsRef.current;
      thumbnailSampler.attachUrl(appleMobile ? null : url);
      await controllerRef.current?.openUrl(url, {
        displayName: options?.displayName,
        fileId: options?.fileId,
        sourceKind: options?.sourceKind ?? 'url',
        sourceUrl: options?.sourceUrl ?? url,
        initialVolume: curPrefs.audio.volume,
        initialMuted: curPrefs.audio.muted,
        initialRate: curPrefs.video.playbackRate,
        initialEq: curPrefs.audio.eq,
        initialVolumeBoostPct: curPrefs.audio.volumeBoostPct,
        initialLoudnessMode: curPrefs.audio.loudnessMode,
        initialLibass: curPrefs.subtitles.libassEnabled,
      });
      bumpActivity();
    },
    [bumpActivity, cancelActiveGesture, thumbnailSampler]
  );

  const handleOpenMediaLink = useCallback(
    (rawLink: string, continueRecord?: ResumeRecord, torrentFileIndex = 0): string | null => {
      const parsed = parseMediaLinkInput(rawLink);
      if (parsed.kind === 'invalid') {
        setHomeLinkError(parsed.reason);
        return parsed.reason;
      }

      setHomeLinkError(null);

      if (parsed.kind === 'http-media') {
        handleOpenUrlStream(parsed.url, {
          displayName: continueRecord?.fileName || parsed.displayName,
          fileId: continueRecord?.fileId || parsed.fileId,
          sourceKind: 'url',
          sourceUrl: parsed.url,
          resumeAtSec: continueRecord?.positionSec,
        }).catch(() => {});
        return null;
      }

      // Magnet URI: check configured Torrent HTTP Bridge or HTTP WebSeeds first
      const bridgeTemplate = prefsRef.current.video.torrentBridgeUrl;
      const bridgedUrl = resolveTorrentBridgeUrl(bridgeTemplate, parsed.rawUri, torrentFileIndex);
      if (bridgedUrl) {
        handleOpenUrlStream(bridgedUrl, {
          displayName: continueRecord?.fileName || parsed.displayName,
          fileId: continueRecord?.fileId || parsed.fileId,
          sourceKind: 'magnet',
          sourceUrl: parsed.rawUri,
          resumeAtSec: continueRecord?.positionSec,
        }).catch(() => {});
        return null;
      }

      if (parsed.webSeeds.length > 0) {
        handleOpenUrlStream(parsed.webSeeds[0], {
          displayName: continueRecord?.fileName || parsed.displayName,
          fileId: continueRecord?.fileId || parsed.fileId,
          sourceKind: 'magnet',
          sourceUrl: parsed.rawUri,
          resumeAtSec: continueRecord?.positionSec,
        }).catch(() => {});
        return null;
      }

      // Pure P2P magnet with no bridge or WebSeed yet -> inspect cleanly on Home screen
      setContinueCarouselOpen(false);
      setInspectedMagnet({
        displayName: parsed.displayName,
        infoHash: parsed.infoHash,
        rawUri: parsed.rawUri,
        trackers: parsed.trackers,
        webSeeds: parsed.webSeeds,
      });
      return null;
    },
    [handleOpenUrlStream]
  );

  const handleOpenTorrentFile = useCallback(
    async (file: File) => {
      setHomeLinkError(null);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const meta = await parseTorrentBytes(bytes, file.name.replace(/\.torrent$/i, ''));
        const bridgeTemplate = prefsRef.current.video.torrentBridgeUrl;
        const magnetOrHash = meta.magnetUri ?? meta.infoHash ?? '';
        const bridgedUrl = magnetOrHash
          ? resolveTorrentBridgeUrl(bridgeTemplate, magnetOrHash, 0)
          : null;

        if (bridgedUrl) {
          await handleOpenUrlStream(bridgedUrl, {
            displayName: meta.name,
            fileId: meta.infoHash ? `magnet:${meta.infoHash}` : undefined,
            sourceKind: 'magnet',
            sourceUrl: meta.magnetUri ?? undefined,
          });
          return;
        }

        if (meta.webSeeds.length > 0) {
          await handleOpenUrlStream(meta.webSeeds[0], {
            displayName: meta.name,
            fileId: meta.infoHash ? `magnet:${meta.infoHash}` : undefined,
            sourceKind: 'magnet',
            sourceUrl: meta.magnetUri ?? undefined,
          });
          return;
        }

        setInspectedMagnet({
          displayName: meta.name,
          infoHash: meta.infoHash ?? 'unknown',
          rawUri: meta.magnetUri ?? file.name,
          trackers: meta.trackers,
          webSeeds: meta.webSeeds,
          files: meta.files,
          totalSizeBytes: meta.totalSizeBytes,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not parse .torrent file.';
        setHomeLinkError(`Invalid .torrent file: ${msg}`);
      }
    },
    [handleOpenUrlStream]
  );

  // Build or append a Temporary Playlist in the episode queue from multi-file drag-and-drop,
  // or attach dropped external subtitle files (.ass, .ssa, .srt, .vtt) directly to active playback.
  const handleDropFiles = useCallback(
    async (droppedFiles: File[], appendToExisting = false) => {
      if (droppedFiles.length === 0) return;
      setHomeFolderNotice(null);

      const result = buildTemporaryDropPlaylist(
        droppedFiles,
        appendToExisting ? episodeQueue : []
      );

      // Subtitle-only drop: attach immediately to active playback without interrupting video
      if (result.addedCount === 0 && result.subtitleFiles.length > 0 && result.torrentFiles.length === 0) {
        const activeSnap = controllerRef.current?.getSnapshot();
        if (activeSnap && activeSnap.status !== 'idle') {
          await attachExternalSubtitleFiles(result.subtitleFiles, true);
          bumpActivity();
        } else {
          setHomeFolderNotice(
            'Drop a video alongside subtitles, or drag .ass / .srt / .vtt files onto the player while watching.'
          );
        }
        return;
      }

      // Single .torrent dropped with no video files
      if (result.items.length === 0 && result.torrentFiles.length > 0) {
        await handleOpenTorrentFile(result.torrentFiles[0]);
        return;
      }

      if (result.items.length === 0) {
        setHomeFolderNotice(
          'No playable video files (.mkv, .mp4, .webm, .mov, .avi, .ts) were found in that drop.'
        );
        return;
      }

      // Pair any companion sidecar subtitle files with dropped video(s)
      const companionMap = resolveCompanionSubtitlesForDrop(result.items, result.subtitleFiles);
      if (!appendToExisting) {
        sidecarSubtitlesRef.current = companionMap;
      } else if (companionMap.size > 0) {
        for (const [key, subs] of companionMap.entries()) {
          sidecarSubtitlesRef.current.set(key, subs);
        }
      }

      // Single dropped video (not appending to an existing temporary playlist) plays directly
      if (!appendToExisting && result.items.length === 1) {
        const singleFile = result.items[0].file;
        await handleOpenFile(singleFile, {
          companionSubtitles: companionMap.get(getLocalFileSidecarKey(singleFile)),
        });
        return;
      }

      // Compute file fingerprints for resume progress bars (bounded for responsiveness)
      const enriched: EpisodeQueueItem[] = await Promise.all(
        result.items.map(async (item, idx) => {
          if (item.fileId) return item;
          let fileId: string | undefined;
          if (idx < 60) {
            try {
              fileId = await computeFileFingerprint(item.file);
            } catch {
              fileId = undefined;
            }
          }
          return { ...item, fileId };
        })
      );

      if (appendToExisting && currentEpisodeIndex >= 0 && episodeQueue[currentEpisodeIndex]) {
        const activeId = episodeQueue[currentEpisodeIndex].id;
        const nextActiveIdx = Math.max(
          0,
          enriched.findIndex((it) => it.id === activeId)
        );
        setEpisodeQueue(enriched);
        setIsTemporaryPlaylist(true);
        setActiveFolderId(null);
        setActiveFolderLabel(result.label);
        setCurrentEpisodeIndex(nextActiveIdx);
        flashHud('playlist', `Added ${result.addedCount} · ${enriched.length} in playlist`);
        announce(`Added ${result.addedCount} videos to temporary playlist`);
        return;
      }

      setEpisodeQueue(enriched);
      setIsTemporaryPlaylist(true);
      setActiveFolderId(null);
      setActiveFolderLabel(result.label);
      setCurrentEpisodeIndex(0);

      await handleOpenFile(enriched[0].file, {
        keepQueue: true,
        episodeIndex: 0,
        companionSubtitles: companionMap.get(getLocalFileSidecarKey(enriched[0].file)),
      });

      const skipSuffix =
        result.skippedCount > 0
          ? ` (${result.skippedCount} non-video ${result.skippedCount === 1 ? 'file' : 'files'} skipped)`
          : '';
      flashHud('playlist', `Temporary Playlist · ${enriched.length} videos`);
      announce(`Temporary playlist created with ${enriched.length} videos${skipSuffix}`);
      if (result.skippedCount > 0) {
        flashPipNote(`Temporary playlist ready (${enriched.length} videos)${skipSuffix}`);
      }
    },
    [
      episodeQueue,
      currentEpisodeIndex,
      handleOpenFile,
      handleOpenTorrentFile,
      attachExternalSubtitleFiles,
      bumpActivity,
      flashHud,
      flashPipNote,
      announce,
    ]
  );

  const handleSaveMagnetToContinueWatching = useCallback((info: ActiveMagnetInspectState) => {
    const fileId = `magnet:${info.infoHash}`;
    const prevRec = fileStoreRef.current.resume[fileId];
    const magnetRecord: ResumeRecord = {
      fileId,
      fileName: info.displayName,
      fileSize: info.totalSizeBytes ?? 0,
      positionSec: prevRec?.positionSec ?? 0,
      durationSec: prevRec?.durationSec ?? 0,
      updatedAt: Date.now(),
      sourceKind: 'magnet',
      sourceUrl: info.rawUri,
      thumbnailDataUrl: prevRec?.thumbnailDataUrl,
    };
    setFileStore((prev) => ({
      ...prev,
      resume: {
        ...prev.resume,
        [fileId]: magnetRecord,
      },
    }));
    lastSyncedProgressRef.current[fileId] = magnetRecord;
    putProgressRecord(magnetRecord).catch(() => {});
    broadcastProgressUpsert(magnetRecord);
    setHomeFolderNotice(`Saved "${info.displayName}" to Continue Watching.`);
  }, []);

  const handleRemoveRecentlyWatched = useCallback((fileId: string) => {
    delete lastSyncedProgressRef.current[fileId];
    setSavedFileHandleIds((prev) => prev.filter((id) => id !== fileId));
    setFileStore((prev) => ({
      ...prev,
      resume: removeProgressRecordFromMap(prev.resume, fileId),
    }));
    deleteProgressRecord(fileId).catch(() => {});
    deleteFileHandle(fileId).catch(() => {});
    broadcastProgressDelete(fileId);
  }, []);

  // Timestamp Bookmarks state & handlers
  const currentFileBookmarks = useMemo(
    () => (session?.fileId ? fileStore.bookmarks[session.fileId] ?? [] : []),
    [fileStore.bookmarks, session?.fileId]
  );

  const allBookmarks = useMemo(
    () => getAllBookmarksFlattened(fileStore.bookmarks),
    [fileStore.bookmarks]
  );

  const handleAddBookmark = useCallback(
    (label?: string, options?: { note?: string; tags?: string[] }) => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      const fid = snap?.fileId;
      if (!ctrl || !snap || !fid || snap.status === 'idle') return;
      const thumb = captureFrameThumbnail(
        ctrl.getActiveVideoSource() ?? ctrl.getRawVideoSource(),
        160,
        0.68
      );
      const now = Date.now();
      const baseBookmarks = fileStoreRef.current.bookmarks;
      const upsertInput = {
        fileId: fid,
        fileName: snap.fileName,
        timeSec: snap.currentTime,
        label,
        note: options?.note,
        tags: options?.tags,
        thumbnailDataUrl: thumb,
        now,
      };
      const computed = upsertBookmarkForFile(baseBookmarks, upsertInput);
      setFileStore((prev) => {
        const nextMap =
          prev.bookmarks === baseBookmarks
            ? computed.nextMap
            : upsertBookmarkForFile(prev.bookmarks, upsertInput).nextMap;
        return { ...prev, bookmarks: nextMap };
      });
      triggerBookmarkSavePulse(
        computed.bookmark.id,
        computed.bookmark.timeSec,
        computed.updatedExisting
      );
      bumpActivity();
      const verb = computed.updatedExisting ? 'Updated' : 'Bookmarked';
      flashHud('bookmark', `${verb} ${formatTime(computed.bookmark.timeSec)}`, 1150);
      announce(
        `${computed.updatedExisting ? 'Bookmark updated' : 'Bookmark saved'} at ${formatTime(
          computed.bookmark.timeSec
        )}`
      );
    },
    [triggerBookmarkSavePulse, bumpActivity, flashHud, announce]
  );

  // Enforce active A–B loop boundary during playback without double-seeking
  useEffect(() => {
    if (!session || session.status !== 'playing') return;
    const wrapTarget = getAbLoopWrapTarget(abLoop, session.currentTime);
    if (wrapTarget === null) return;
    const now = Date.now();
    if (now - abLoopLastWrapAtRef.current < 180) return;
    abLoopLastWrapAtRef.current = now;
    controllerRef.current?.seek(wrapTarget).catch(() => {});
  }, [session?.currentTime, session?.status, abLoop]);

  // Cancel Up Next countdown automatically if playback resumes or returns to idle
  useEffect(() => {
    if (!upNextState) return;
    if (!session || session.status === 'idle' || session.status === 'playing') {
      setUpNextState(null);
    }
  }, [session?.status, upNextState]);

  // Tick Up Next 5-second countdown and advance cleanly when it reaches zero
  // (pauses automatically while user has an interactive menu/popover open so episodes never switch mid-action)
  useEffect(() => {
    if (!upNextState) return;
    if (activeMenu && activeMenu !== 'gototime') return;
    if (upNextState.secondsRemaining <= 0) {
      const targetIdx = upNextState.nextIndex;
      setUpNextState(null);
      handleSelectEpisode(targetIdx);
      return;
    }
    const timer = window.setTimeout(() => {
      setUpNextState((prev) =>
        prev ? { ...prev, secondsRemaining: prev.secondsRemaining - 1 } : null
      );
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextState, activeMenu, handleSelectEpisode]);

  useEffect(() => {
    return () => {
      if (shutterTimerRef.current !== null) {
        window.clearTimeout(shutterTimerRef.current);
      }
      if (bookmarkPulseTimerRef.current !== null) {
        window.clearTimeout(bookmarkPulseTimerRef.current);
      }
    };
  }, []);

  // Sleep Timer countdown & optional gentle 5-second audio fade-out before pausing or returning Home
  useEffect(() => {
    if (sleepTimer.mode !== 'timed' || sleepTimer.targetEpochMs === null) {
      if (sleepFadeActiveRef.current) {
        sleepFadeActiveRef.current = false;
        controllerRef.current?.setVolume(prefsRef.current.audio.volume);
      }
      return;
    }

    const tick = () => {
      const now = Date.now();
      setSleepClockMs(now);
      const remainingSec = getSleepTimerRemainingSec(sleepTimer, now);
      if (remainingSec === null) return;

      if (remainingSec <= 0) {
        if (sleepFadeActiveRef.current) {
          sleepFadeActiveRef.current = false;
          controllerRef.current?.setVolume(prefsRef.current.audio.volume);
        }
        const finishAction = normalizeSleepAction(sleepTimer.action);
        setSleepTimer((prev) =>
          createOffSleepTimer({ action: prev.action, fadeAudio: prev.fadeAudio })
        );
        if (finishAction === 'stop-home') {
          setIsMiniPlayer(false);
          setIsFullWindow(false);
          setSplitCompareActive(false);
          setActiveMenu(null);
          controllerRef.current?.closeSession().catch(() => {});
          announce('Sleep timer ended, playback stopped and returned to Home');
        } else {
          controllerRef.current?.pause();
          flashHud('pause', 'Sleep timer ended');
          announce('Sleep timer ended, playback paused');
        }
        return;
      }

      if (sleepTimer.fadeAudio !== false && remainingSec <= SLEEP_FADE_DURATION_SEC) {
        sleepFadeActiveRef.current = true;
        const fadedVol = computeSleepFadeVolume(prefsRef.current.audio.volume, remainingSec);
        controllerRef.current?.setVolume(fadedVol);
      } else if (sleepFadeActiveRef.current) {
        sleepFadeActiveRef.current = false;
        controllerRef.current?.setVolume(prefsRef.current.audio.volume);
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [sleepTimer, announce, flashHud]);

  const handleSelectSleepTimer = useCallback(
    (minutes: number | 'episode' | null) => {
      if (sleepFadeActiveRef.current) {
        sleepFadeActiveRef.current = false;
        controllerRef.current?.setVolume(prefsRef.current.audio.volume);
      }
      if (minutes === null) {
        setSleepTimer((prev) =>
          createOffSleepTimer({ action: prev.action, fadeAudio: prev.fadeAudio })
        );
        announce('Sleep timer off');
        return;
      }
      if (minutes === 'episode') {
        setSleepTimer((prev) =>
          createEndOfEpisodeSleepTimer({ action: prev.action, fadeAudio: prev.fadeAudio })
        );
        flashHud('pause', 'Sleep · End of ep');
        announce('Sleep timer set to end of episode');
        return;
      }
      const now = Date.now();
      setSleepClockMs(now);
      setSleepTimer((prev) =>
        createTimedSleepTimer(minutes, now, { action: prev.action, fadeAudio: prev.fadeAudio })
      );
      flashHud('pause', `Sleep · ${minutes}m`);
      announce(`Sleep timer set for ${minutes} minutes`);
    },
    [announce, flashHud]
  );

  const handleAdjustSleepTimer = useCallback(
    (deltaMinutes: number) => {
      const now = Date.now();
      setSleepClockMs(now);
      setSleepTimer((prev) => {
        const next = adjustSleepTimerMinutes(prev, deltaMinutes, now);
        const label = formatSleepTimerLabel(next, now);
        if (label) {
          announce(`Sleep timer adjusted to ${label}`);
        }
        return next;
      });
    },
    [announce]
  );

  const handleUpdateSleepTimerOptions = useCallback(
    (patch: SleepTimerOptions) => {
      if (patch.fadeAudio === false && sleepFadeActiveRef.current) {
        sleepFadeActiveRef.current = false;
        controllerRef.current?.setVolume(prefsRef.current.audio.volume);
      }
      setSleepTimer((prev) => updateSleepTimerOptions(prev, patch));
      if (patch.action) {
        announce(
          patch.action === 'stop-home'
            ? 'Sleep timer will stop playback and return to Home'
            : 'Sleep timer will pause playback'
        );
      }
    },
    [announce]
  );

  const handleOpenSleepQuickSettings = useCallback(() => {
    setSubtitleAutoOpened(false);
    setVideoMenuOpenSleep(true);
    setActiveMenu('video');
    bumpActivity();
  }, [bumpActivity]);

  const sleepTimerLabel = useMemo(
    () => formatSleepTimerLabel(sleepTimer, sleepClockMs),
    [sleepTimer, sleepClockMs]
  );

  // Sync OS Media Session metadata & playback state (respects School Mode privacy)
  const activeResumeThumb = session?.fileId
    ? fileStore.resume[session.fileId]?.thumbnailDataUrl ?? null
    : null;
  const activeEpisodeBadge =
    currentEpisodeIndex >= 0 ? episodeQueue[currentEpisodeIndex]?.episodeBadge ?? null : null;

  useEffect(() => {
    const status = session?.status ?? 'idle';
    const isMediaActive = status !== 'idle' && status !== 'error';
    const playbackState: 'none' | 'paused' | 'playing' = !isMediaActive
      ? 'none'
      : status === 'playing'
        ? 'playing'
        : 'paused';

    const metadata = isMediaActive
      ? buildBrowserMediaMetadata({
          displayName: session?.fileName ?? '',
          cleanedTitle: parsedFilename?.cleanedTitle ?? null,
          episodeBadge: activeEpisodeBadge,
          schoolModeEnabled: prefs.schoolMode.enabled,
          artworkDataUrl: activeResumeThumb,
        })
      : null;

    syncNavigatorMediaSessionMetadata(metadata, playbackState);
  }, [
    session?.status,
    session?.fileName,
    parsedFilename?.cleanedTitle,
    activeEpisodeBadge,
    prefs.schoolMode.enabled,
    activeResumeThumb,
  ]);

  // Sync OS Media Session scrubber position state (rounded to whole seconds to avoid chatter)
  const roundedMediaSessionSec = Math.floor(session?.currentTime ?? 0);
  useEffect(() => {
    const status = session?.status ?? 'idle';
    if (status === 'idle' || status === 'opening' || status === 'error') {
      syncNavigatorMediaPositionState(null);
      return;
    }
    const posState = buildSafeMediaPositionState({
      durationSec: session?.duration ?? 0,
      positionSec: roundedMediaSessionSec,
      playbackRate: session?.actualPlaybackRate ?? prefs.video.playbackRate,
    });
    syncNavigatorMediaPositionState(posState);
  }, [
    session?.status,
    session?.duration,
    roundedMediaSessionSec,
    session?.actualPlaybackRate,
    prefs.video.playbackRate,
  ]);

  // Bind hardware media keys & lock-screen actions (Play/Pause, Seek ±10s, Scrub, Prev/Next Episode)
  const hasPrevEpisodeForMediaSession = currentEpisodeIndex > 0;
  const hasNextEpisodeForMediaSession =
    currentEpisodeIndex >= 0 && currentEpisodeIndex < episodeQueue.length - 1;

  useEffect(() => {
    if (!session || session.status === 'idle') return;
    return bindNavigatorMediaSessionHandlers({
      onPlay: () => {
        controllerRef.current?.play().catch(() => {});
      },
      onPause: () => {
        controllerRef.current?.pause();
      },
      onSeekBackward: (offsetSec) => {
        const cur = controllerRef.current?.getSnapshot().currentTime ?? 0;
        controllerRef.current?.seek(Math.max(0, cur - offsetSec)).catch(() => {});
      },
      onSeekForward: (offsetSec) => {
        const snap = controllerRef.current?.getSnapshot();
        if (!snap) return;
        const maxDur = snap.duration > 0 ? snap.duration : snap.currentTime + offsetSec;
        controllerRef.current?.seek(Math.min(maxDur, snap.currentTime + offsetSec)).catch(() => {});
      },
      onSeekTo: (timeSec) => {
        controllerRef.current?.seek(timeSec).catch(() => {});
      },
      onPrevEpisode: hasPrevEpisodeForMediaSession
        ? () => {
            const idx = currentEpisodeIndexRef.current;
            if (idx > 0) handleSelectEpisode(idx - 1);
          }
        : undefined,
      onNextEpisode: hasNextEpisodeForMediaSession
        ? () => {
            const idx = currentEpisodeIndexRef.current;
            if (idx >= 0 && idx < episodeQueueRef.current.length - 1) {
              handleSelectEpisode(idx + 1);
            }
          }
        : undefined,
    });
  }, [
    Boolean(session && session.status !== 'idle'),
    hasPrevEpisodeForMediaSession,
    hasNextEpisodeForMediaSession,
    handleSelectEpisode,
  ]);

  const handleSetAbLoopStart = useCallback(() => {
    const snap = controllerRef.current?.getSnapshot();
    if (!snap || snap.status === 'idle') return;
    const next = setAbLoopStart(abLoopRef.current, snap.currentTime, snap.duration);
    setAbLoop(next);
    const label = `Loop A · ${formatTime(next.startSec ?? 0)}`;
    flashHud('repeat', label);
    announce(label);
  }, [flashHud, announce]);

  const handleSetAbLoopEnd = useCallback(() => {
    const snap = controllerRef.current?.getSnapshot();
    if (!snap || snap.status === 'idle') return;
    const next = setAbLoopEnd(abLoopRef.current, snap.currentTime, snap.duration);
    setAbLoop(next);
    if (next.startSec !== null && next.endSec !== null) {
      const label = `Loop ${formatTime(next.startSec)} → ${formatTime(next.endSec)}`;
      flashHud('repeat', label);
      announce(label);
    }
  }, [flashHud, announce]);

  const handleClearAbLoop = useCallback(() => {
    setAbLoop(EMPTY_AB_LOOP);
    flashHud('repeat', 'Loop cleared');
    announce('A–B segment loop cleared');
  }, [flashHud, announce]);

  const handleCycleAbLoop = useCallback(
    (binding?: string) => {
      const snap = controllerRef.current?.getSnapshot();
      if (!snap || snap.status === 'idle') return;
      const { next, action } = advanceAbLoop(abLoopRef.current, snap.currentTime, snap.duration);
      setAbLoop(next);
      const detail =
        action === 'set-a' && next.startSec !== null
          ? `Point A · ${formatTime(next.startSec)}`
          : action === 'set-b' && next.startSec !== null && next.endSec !== null
          ? `${formatTime(next.startSec)} → ${formatTime(next.endSec)}`
          : 'Cleared';
      if (binding && prefsRef.current.video.showShortcutOverlay) {
        flashShortcutOverlay('abLoop', binding, detail);
      } else {
        flashHud('repeat', action === 'cleared' ? 'Loop cleared' : `Loop ${detail}`);
      }
      announce(`A–B loop ${detail}`);
    },
    [flashHud, flashShortcutOverlay, announce]
  );

  const handleToggleRepeatVideo = useCallback(() => {
    setRepeatVideo((prev) => {
      const next = !prev;
      flashHud('repeat', next ? 'Repeat on' : 'Repeat off');
      announce(next ? 'Repeat current video enabled' : 'Repeat current video disabled');
      return next;
    });
  }, [flashHud, announce]);

  const handleFrameStep = useCallback(
    (direction: -1 | 1, binding?: string) => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap || snap.status === 'idle') return;
      if (snap.status === 'playing') {
        ctrl.pause();
      }
      const fps = snap.diagnostics.sourceFps ?? snap.diagnostics.measuredFps;
      const { targetSec } = computeFrameStepTarget(snap.currentTime, snap.duration, fps, direction);
      ctrl.seek(targetSec).catch(() => {});
      const stepLabel = direction > 0 ? '+1 frame' : '−1 frame';
      const detail = `${stepLabel} · ${formatTime(targetSec)}`;
      const actionId: ShortcutActionId = direction > 0 ? 'frameStepForward' : 'frameStepBack';
      if (binding && prefsRef.current.video.showShortcutOverlay) {
        flashShortcutOverlay(actionId, binding, detail);
      } else {
        flashHud(direction > 0 ? 'stepForward' : 'stepBack', detail);
      }
      announce(`Stepped ${stepLabel} to ${formatTime(targetSec)}`);
    },
    [flashHud, flashShortcutOverlay, announce]
  );

  const handleCaptureFrame = useCallback(
    (binding?: string) => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap || snap.status === 'idle') return;

      const source = ctrl.getActiveVideoSource() ?? ctrl.getRawVideoSource();
      if (!source) {
        flashHud('camera', 'Frame unavailable');
        return;
      }

      const width =
        source instanceof HTMLVideoElement ? source.videoWidth : source.width;
      const height =
        source instanceof HTMLVideoElement ? source.videoHeight : source.height;
      if (width <= 0 || height <= 0) {
        flashHud('camera', 'Frame unavailable');
        return;
      }

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = width;
      exportCanvas.height = height;
      const ctx = exportCanvas.getContext('2d');
      if (!ctx) return;

      const isAnime4kRendered =
        snap.diagnostics.anime4kStatus === 'active' && !compareBypass;
      if (!isAnime4kRendered) {
        const cssFilter = buildVideoColorFilterCss(prefsRef.current.video.color, {
          bypass: compareBypass,
        });
        if (cssFilter && cssFilter !== 'none') {
          ctx.filter = cssFilter;
        }
      }

      try {
        ctx.drawImage(source, 0, 0, width, height);
      } catch {
        flashHud('camera', 'Cross-origin frame blocked');
        return;
      }

      const filename = buildFrameCaptureFilename(snap.fileName, snap.currentTime);
      const triggerDownload = (href: string, revokeAfter: boolean) => {
        const a = document.createElement('a');
        a.href = href;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (revokeAfter) {
          window.setTimeout(() => URL.revokeObjectURL(href), 2000);
        }
      };

      if (typeof exportCanvas.toBlob === 'function') {
        exportCanvas.toBlob((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          triggerDownload(url, true);
        }, 'image/png');
      } else {
        try {
          triggerDownload(exportCanvas.toDataURL('image/png'), false);
        } catch {
          flashHud('camera', 'Export unavailable');
          return;
        }
      }

      // Brief optical shutter pulse on stage
      setShutterFlashId(Date.now());
      if (shutterTimerRef.current !== null) window.clearTimeout(shutterTimerRef.current);
      shutterTimerRef.current = window.setTimeout(() => setShutterFlashId(0), 190);

      const detail = `${width}×${height} PNG`;
      if (binding && prefsRef.current.video.showShortcutOverlay) {
        flashShortcutOverlay('captureFrame', binding, detail);
      } else {
        flashHud('camera', `Saved ${detail}`);
      }
      announce(`Saved frame screenshot as ${filename}`);
    },
    [compareBypass, flashHud, flashShortcutOverlay, announce]
  );

  const handleRenameBookmark = useCallback(
    (fileId: string, bookmarkId: string, nextLabel: string) => {
      setFileStore((prev) => ({
        ...prev,
        bookmarks: renameBookmarkInMap(prev.bookmarks, fileId, bookmarkId, nextLabel),
      }));
    },
    []
  );

  const handleUpdateBookmark = useCallback(
    (
      fileId: string,
      bookmarkId: string,
      patch: {
        timeSec: number;
        label: string;
        note?: string;
        tags?: string[];
        thumbnailDataUrl?: string;
      }
    ) => {
      const maxDurationSec = controllerRef.current?.getSnapshot()?.duration;
      setFileStore((prev) => {
        const res = updateBookmarkInMap(prev.bookmarks, fileId, bookmarkId, {
          ...patch,
          maxDurationSec,
        });
        return { ...prev, bookmarks: res.nextMap };
      });
      triggerBookmarkSavePulse(bookmarkId, patch.timeSec, true);
      flashHud('bookmark', `Updated ${formatTime(patch.timeSec)}`, 1150);
      announce(`Bookmark updated to ${formatTime(patch.timeSec)}`);
    },
    [triggerBookmarkSavePulse, flashHud, announce]
  );

  const handleCaptureCurrentBookmarkFrame = useCallback((): string | undefined => {
    const ctrl = controllerRef.current;
    if (!ctrl) return undefined;
    return captureFrameThumbnail(
      ctrl.getActiveVideoSource() ?? ctrl.getRawVideoSource(),
      192,
      0.72
    );
  }, []);

  const handleDeleteBookmark = useCallback((fileId: string, bookmarkId: string) => {
    setFileStore((prev) => ({
      ...prev,
      bookmarks: deleteBookmarkFromMap(prev.bookmarks, fileId, bookmarkId),
    }));
  }, []);

  const handleImportBookmarks = useCallback(
    (items: BookmarkImportCandidate[]): { addedCount: number; updatedCount: number } => {
      const snap = controllerRef.current?.getSnapshot();
      const activeId = snap?.fileId ?? session?.fileId;
      const activeName = snap?.fileName ?? session?.fileName ?? 'Video';
      if (!activeId || items.length === 0) {
        return { addedCount: 0, updatedCount: 0 };
      }
      const maxDurationSec =
        snap?.duration && Number.isFinite(snap.duration) && snap.duration > 0
          ? snap.duration
          : session?.duration;

      const baseBookmarks = fileStoreRef.current.bookmarks;
      const computed = mergeImportedBookmarksForFile(baseBookmarks, {
        fileId: activeId,
        fileName: activeName,
        items,
        maxDurationSec,
      });

      setFileStore((prev) => {
        const nextMap =
          prev.bookmarks === baseBookmarks
            ? computed.nextMap
            : mergeImportedBookmarksForFile(prev.bookmarks, {
                fileId: activeId,
                fileName: activeName,
                items,
                maxDurationSec,
              }).nextMap;
        return { ...prev, bookmarks: nextMap };
      });

      const totalTouched = computed.addedCount + computed.updatedCount;
      if (computed.lastBookmark && totalTouched > 0) {
        triggerBookmarkSavePulse(
          computed.lastBookmark.id,
          computed.lastBookmark.timeSec,
          computed.addedCount === 0
        );
        const label =
          computed.addedCount > 0
            ? `Imported ${computed.addedCount}`
            : `Updated ${computed.updatedCount}`;
        flashHud('bookmark', label, 1300);
        announce(
          `Imported ${computed.addedCount} bookmarks and updated ${computed.updatedCount}`
        );
      }

      return {
        addedCount: computed.addedCount,
        updatedCount: computed.updatedCount,
      };
    },
    [session?.fileId, session?.fileName, session?.duration, triggerBookmarkSavePulse, flashHud, announce]
  );

  const handleJumpToBookmark = useCallback(
    (timeSec: number) => {
      controllerRef.current?.seek(timeSec).catch(() => {});
      bumpActivity();
      flashHud('bookmark', formatTime(timeSec));
    },
    [bumpActivity, flashHud]
  );

  // Drag-and-drop file(s) opening on desktop (single file or multi-file temporary playlist)
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
    const count = e.dataTransfer?.items?.length || e.dataTransfer?.files?.length || 0;
    if (count > 0) setDragFileCount(count);
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
      setDragFileCount(0);
    }
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    setDragFileCount(0);
    const dt = e.dataTransfer;
    collectEntriesFromDataTransfer(dt)
      .then((res) => {
        if (res.hasDirectory) {
          ingestEpisodeEntries(
            res.directoryEntries,
            'input',
            res.rootDirectoryName ?? undefined,
            undefined,
            null,
            res.directorySubtitleEntries
          ).catch(() => {});
        } else if (res.looseFiles.length > 0) {
          handleDropFiles(res.looseFiles, false).catch(() => {});
        }
      })
      .catch(() => {
        const files = Array.from(dt?.files ?? []);
        if (files.length > 0) {
          handleDropFiles(files, false).catch(() => {});
        }
      });
  };

  // Resume modal actions
  const finishResumeStep = useCallback(() => {
    setPendingResume(null);
    if (pendingAutoSubtitlePicker) {
      setPendingAutoSubtitlePicker(false);
      setSubtitleAutoOpened(true);
      setSubtitleMenuView('tracks');
      setActiveMenu('subtitles');
    }
  }, [pendingAutoSubtitlePicker]);

  const handleResumeContinue = useCallback(async () => {
    const rec = pendingResume;
    finishResumeStep();
    if (rec && controllerRef.current) {
      await controllerRef.current.seek(rec.positionSec);
      await controllerRef.current.play();
      announce(`Resumed from ${Math.floor(rec.positionSec)} seconds`);
    }
  }, [pendingResume, finishResumeStep, announce]);

  const handleResumeStartOver = useCallback(async () => {
    const rec = pendingResume;
    finishResumeStep();
    if (rec) {
      delete lastSyncedProgressRef.current[rec.fileId];
      setFileStore((prev) => ({
        ...prev,
        resume: removeProgressRecordFromMap(prev.resume, rec.fileId),
      }));
      deleteProgressRecord(rec.fileId).catch(() => {});
      broadcastProgressDelete(rec.fileId);
    }
    if (controllerRef.current) {
      await controllerRef.current.seek(0);
      await controllerRef.current.play();
      announce('Started over from the beginning');
    }
  }, [pendingResume, finishResumeStep, announce]);

  // Subtitle selection & dismiss-without-choosing handling
  const handleSelectSubtitleTrack = useCallback(
    async (trackId: string | null) => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap) return;

      const track = trackId
        ? snap.subtitleTracks.find((t) => t.id === trackId) ?? null
        : null;

      setPrefs((prev) => ({
        ...prev,
        subtitles: applyExplicitSubtitleChoice(prev.subtitles, track),
      }));
      setSubtitleAutoOpened(false);

      const offsetKey =
        snap.fileId && trackId ? `${snap.fileId}::${trackId}` : null;
      const savedOffset = offsetKey ? fileStoreRef.current.subtitleOffsetsMs[offsetKey] ?? 0 : 0;
      await ctrl.selectSubtitleTrack(trackId, savedOffset);
      announce(track ? `Subtitles set to ${track.label}` : 'Subtitles turned off');
    },
    [announce]
  );

  const handleCloseActiveMenu = useCallback(() => {
    if (activeMenu === 'subtitles' && subtitleAutoOpened) {
      setPrefs((prev) => ({
        ...prev,
        subtitles: applySubtitlePickerDismissed(prev.subtitles),
      }));
      setSubtitleAutoOpened(false);
    }
    setActiveMenu(null);
  }, [activeMenu, subtitleAutoOpened]);

  const handleSubtitleDelayChange = useCallback((ms: number) => {
    const ctrl = controllerRef.current;
    const snap = ctrl?.getSnapshot();
    if (!ctrl || !snap) return;
    ctrl.setSubtitleDelayMs(ms);
    if (snap.fileId && snap.activeSubtitleTrackId) {
      const key = `${snap.fileId}::${snap.activeSubtitleTrackId}`;
      setFileStore((prev) => ({
        ...prev,
        subtitleOffsetsMs: { ...prev.subtitleOffsetsMs, [key]: ms },
      }));
    }
  }, []);

  const handleSelectAudioTrack = useCallback(
    async (trackId: number) => {
      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap) return;
      const ok = await ctrl.selectAudioTrack(trackId);
      if (ok) {
        const chosen = snap.audioTracks.find((t) => t.id === trackId);
        if (chosen && chosen.language !== 'und') {
          setPrefs((prev) => ({
            ...prev,
            audio: { ...prev.audio, preferredLanguage: chosen.language },
          }));
        }
        announce(chosen ? `Audio switched to ${chosen.label}` : 'Audio track switched');
      }
    },
    [announce]
  );

  const handleEqChange = useCallback((eq: AudioEqSettings) => {
    setPrefs((prev) => ({ ...prev, audio: { ...prev.audio, eq } }));
    controllerRef.current?.setAudioEq(eq);
  }, []);

  const handleVolumeBoostChange = useCallback(
    (boostPct: number) => {
      const clamped = clampVolumeBoostPct(boostPct);
      setPrefs((prev) => ({
        ...prev,
        audio: { ...prev.audio, volumeBoostPct: clamped },
      }));
      flashHud('vol', `Boost ${clamped}%`);
      announce(`Volume boost set to ${clamped}%`);
    },
    [flashHud, announce]
  );

  const handleLoudnessModeChange = useCallback(
    (mode: AudioLoudnessMode) => {
      setPrefs((prev) => ({
        ...prev,
        audio: { ...prev.audio, loudnessMode: mode },
      }));
      const label = LOUDNESS_MODE_PRESETS[mode].label;
      flashHud('vol', mode === 'off' ? 'Normal range' : label);
      announce(`Dynamic range leveling set to ${label}`);
    },
    [flashHud, announce]
  );

  const handleEpisodesViewModeChange = useCallback(
    (mode: EpisodesViewMode) => {
      setPrefs((prev) =>
        prev.video.episodesViewMode === mode
          ? prev
          : {
              ...prev,
              video: { ...prev.video, episodesViewMode: mode },
            }
      );
      announce(mode === 'grid' ? 'Episode grid view enabled' : 'Episode list view enabled');
    },
    [announce]
  );

  const handleVolumeChange = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setPrefs((prev) => ({
      ...prev,
      audio: { ...prev.audio, volume: clamped, muted: clamped === 0 ? prev.audio.muted : false },
    }));
    controllerRef.current?.setVolume(clamped);
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !prefsRef.current.audio.muted;
    setPrefs((prev) => ({
      ...prev,
      audio: { ...prev.audio, muted: nextMuted },
    }));
    controllerRef.current?.setMuted(nextMuted);
    flashHud(
      nextMuted ? 'mute' : 'vol',
      formatEffectiveVolumeLabel(
        prefsRef.current.audio.volume,
        prefsRef.current.audio.volumeBoostPct,
        nextMuted
      )
    );
  }, [flashHud]);

  const handlePlaybackRateChange = useCallback(
    (rate: number) => {
      const res = controllerRef.current?.setPlaybackRate(rate);
      const applied = res?.appliedRate ?? rate;
      setPrefs((prev) => ({ ...prev, video: { ...prev.video, playbackRate: applied } }));
      flashHud('speed', res?.capped ? `${applied}× (max)` : `${applied}×`);
    },
    [flashHud]
  );

  const handleAnime4KChange = useCallback(
    async (mode: Anime4KMode, quality: Anime4KQuality) => {
      setCompareBypass(false);
      setPrefs((prev) => ({
        ...prev,
        video: { ...prev.video, anime4kMode: mode, anime4kQuality: quality },
      }));
      await controllerRef.current?.setAnime4KConfig(mode, quality);
    },
    []
  );

  const handleResetVisuals = useCallback(async () => {
    setCompareBypass(false);
    setPrefs((prev) => ({
      ...prev,
      video: {
        ...prev.video,
        anime4kMode: 'off',
        color: { preset: 'neutral', ...NEUTRAL_COLOR_VALUES },
      },
    }));
    await controllerRef.current?.setAnime4KConfig('off', prefsRef.current.video.anime4kQuality);
    announce('Reset shaders and color to Natural');
  }, [announce]);

  const refreshBusy = useRef(false);
  const [refreshBackup, setRefreshBackup] = useState<ResumeRecord | null>(null);
  const localCheckpoint = (): ResumeRecord | null => {
    const snap = controllerRef.current?.getSnapshot();
    if (!snap?.fileId || snap.sourceKind !== 'file' || !snap.fileName) return null;
    const backup = refreshBackup?.fileId === snap.fileId ? refreshBackup : null;
    if (backup && (refreshBusy.current || snap.status === 'error' || !snap.duration)) return backup;
    if (!snap.duration || !Number.isFinite(snap.duration)) return null;
    return {
      fileId: snap.fileId,
      fileName: snap.fileName,
      fileSize: snap.fileSize,
      sourceKind: 'file',
      positionSec: Math.max(0, Math.min(snap.duration, snap.currentTime)),
      durationSec: snap.duration,
      updatedAt: Date.now(),
    };
  };

  const reloadPicture = () => {
    const record = localCheckpoint();
    if (!record) return;
    record.updatedAt = Date.now();
    if (!rememberReload(record)) {
      setActiveMenu(null);
      flashPipNote('Browser storage unavailable. Playback was kept open.');
      return;
    }
    // Write synchronously. A React persistence effect may not run before navigation.
    const store = fileStoreRef.current;
    savePerFileStore({ ...store, resume: { ...store.resume, [record.fileId]: record } });
    const current = prefsRef.current;
    savePreferences({
      ...current,
      video: { ...current.video, anime4kMode: 'off' },
      audio: { ...current.audio, showAudioVisualizer: false },
    });
    window.location.reload();
  };
  const canReloadPicture = session?.sourceKind === 'file' && session.fileId && session.duration > 0;
  const [recoveryHint, setRecoveryHint] = useState(false);
  useEffect(() => {
    setRecoveryHint(false);
    setRefreshBackup(null);
  }, [session?.fileId]);
  useEffect(() => {
    if (!recoveryHint || !refreshBackup) return;
    const timer = window.setTimeout(() => setRecoveryHint(false), 15_000);
    return () => window.clearTimeout(timer);
  }, [recoveryHint, refreshBackup]);


  const handleRefreshPicture = async () => {
    const ctrl = controllerRef.current;
    if (!ctrl || refreshBusy.current) return;
    const checkpoint = localCheckpoint();
    setRefreshBackup(checkpoint);
    setRecoveryHint(Boolean(checkpoint));
    refreshBusy.current = true;
    setActiveMenu(null);
    setLensActive(false);
    setMagnifierPos(null);
    setSplitCompareActive(false);
    // Keep the user's color values available for Compare while removing the filter cost.
    setCompareBypass(true);
    setPrefs(p => ({
      ...p,
      video: { ...p.video, anime4kMode: 'off' },
      audio: { ...p.audio, showAudioVisualizer: false },
    }));
    thumbnailSampler.attachFile(null);
    flashPipNote('Rebuilding playback…');
    try {
      const result = await ctrl.refreshPlayback();
      if (result === 'cancelled') {
        setRecoveryHint(false);
        setPipNote(null);
        return;
      }
      if (!checkpoint || result === 'blocked') {
        flashPipNote(result === 'blocked' ? 'Tap Play to resume.' : 'Playback restarted · Original');
      } else {
        setPipNote(null);
      }
    } catch {
      flashPipNote('Could not refresh the picture. Reopen the video to resume.');
    } finally {
      refreshBusy.current = false;
    }
  };

  // Picture-in-Picture / In-Page Mini-Player
  const pipBusy = useRef(false);
  const handleTogglePiPOrMini = useCallback(async () => {
    const ctrl = controllerRef.current;
    if (!ctrl || pipBusy.current) return;
    const snap = ctrl.getSnapshot();
    if (snap.status === 'idle' || snap.status === 'opening') return;
    pipBusy.current = true;
    try {
      setActiveMenu(null);
      if (snap.isNativePiP) return await ctrl.exitNativePiP();
      if (isMiniPlayer) return setIsMiniPlayer(false);
      if (ctrl.isNativePiPSupported()) {
        const res = await ctrl.enterNativePiP();
        if (ctrl !== controllerRef.current || ctrl.getSnapshot().sessionId !== snap.sessionId) return;
        if (res.ok) {
          if (res.note) flashPipNote(res.note);
          return;
        }
      }
      setMagnifierPos(null);
      setIsFullWindow(false);
      setIsMiniPlayer(true);
      announce('Browser PiP unavailable. Switched to mini-player.');
    } finally {
      pipBusy.current = false;
    }
  }, [isMiniPlayer, flashPipNote, announce]);

  // Fullscreen with seamless Full-Window fallback (including Safari webkit fullscreen)
  const handleToggleFullscreen = useCallback(async () => {
    const root = stageRootRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!root) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      if (typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen().catch(() => {});
      } else if (typeof doc.webkitExitFullscreen === 'function') {
        await Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
      setIsFullWindow(false);
      return;
    }
    if (isFullWindow) {
      setIsFullWindow(false);
      return;
    }
    setIsMiniPlayer(false);
    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        return;
      } catch {
        // Fall through to webkit fullscreen or full-window fallback
      }
    }
    if (typeof root.webkitRequestFullscreen === 'function') {
      try {
        await Promise.resolve(root.webkitRequestFullscreen());
        return;
      } catch {
        // Fall through to full-window fallback
      }
    }
    setIsFullWindow(true);
  }, [isFullWindow]);

  // School Mode Panic Redirect
  const handlePanicRedirect = useCallback(() => {
    const sm = prefsRef.current.schoolMode;
    if (!sm.enabled) return;
    const check = validatePanicRedirectUrl(sm.redirectUrl);
    if (!check.valid || !check.normalized) return;

    controllerRef.current?.emergencySilenceAndSave();
    window.location.replace(check.normalized);
  }, []);

  // Anime search & provider writes
  const handleAnimeSearch = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const curProviders = providersRef.current;
    setAnimeSearching(true);
    setAnimeSearchError(null);
    setAnimeSearchResults([]);

    try {
      const results: AnimeCandidate[] = [];
      const errors: string[] = [];

      if (curProviders.anilist.enabled) {
        try {
          const al = await officialAdapters.anilist.searchAnime(trimmed, curProviders.anilist);
          results.push(...al);
        } catch (err) {
          errors.push(`AniList: ${err instanceof Error ? err.message : 'search failed'}`);
        }
      }

      if (curProviders.mal.enabled && curProviders.mal.connectorUrl?.trim()) {
        try {
          const mal = await officialAdapters.mal.searchAnime(trimmed, curProviders.mal);
          results.push(...mal);
        } catch (err) {
          errors.push(`MAL: ${err instanceof Error ? err.message : 'search failed'}`);
        }
      }

      setAnimeSearchResults(results);
      if (results.length === 0 && errors.length > 0) {
        setAnimeSearchError(errors.join(' · '));
      } else if (results.length === 0) {
        setAnimeSearchError('No matching anime titles found. You can still confirm locally.');
      }
    } finally {
      setAnimeSearching(false);
    }
  }, []);

  const handleConfirmAnimeMatch = useCallback(
    async (match: ConfirmedAnimeMatch) => {
      const fid = session?.fileId;
      if (!fid) return;

      const pendingResults = buildPendingSyncResults(providersRef.current);

      setFileStore((prev) => ({
        ...prev,
        lastConfirmedAnime: match,
        tracking: {
          ...prev.tracking,
          [fid]: {
            fileId: fid,
            match,
            markedWatching: true,
            endPromptHandled: false,
            watchedConfirmed: false,
            providerResults: pendingResults,
          },
        },
      }));
      setAnimeSuggestionDismissed(true);

      const { results } = await syncWithProviders({
        mode: 'watching',
        match,
        configs: providersRef.current,
        adapters: officialAdapters,
      });

      setFileStore((prev) => {
        const rec = prev.tracking[fid];
        if (!rec) return prev;
        return {
          ...prev,
          tracking: {
            ...prev.tracking,
            [fid]: { ...rec, providerResults: results },
          },
        };
      });
      announce(`Tracking ${match.title}`);
    },
    [session?.fileId, announce]
  );

  const handleConfirmEpisodeWatched = useCallback(
    async (allowSkipIntervening: boolean) => {
      const fid = session?.fileId;
      if (!fid) return;
      const rec = fileStoreRef.current.tracking[fid];
      if (!rec) {
        setWatchConfirmOpen(false);
        return;
      }

      const pendingResults = buildPendingSyncResults(
        providersRef.current,
        rec.providerResults
      );
      if (Object.values(pendingResults).some((r) => r?.status === 'syncing')) {
        setFileStore((prev) => {
          const existing = prev.tracking[fid];
          if (!existing) return prev;
          return {
            ...prev,
            tracking: {
              ...prev.tracking,
              [fid]: { ...existing, providerResults: pendingResults },
            },
          };
        });
      }

      const { results, needsSkipConfirmation } = await syncWithProviders({
        mode: 'watched',
        match: rec.match,
        configs: providersRef.current,
        adapters: officialAdapters,
        allowSkipIntervening,
        existingResults: rec.providerResults,
      });

      if (needsSkipConfirmation && !allowSkipIntervening) {
        setFileStore((prev) => {
          const existing = prev.tracking[fid];
          if (!existing) return prev;
          return {
            ...prev,
            tracking: {
              ...prev.tracking,
              [fid]: { ...existing, providerResults: rec.providerResults },
            },
          };
        });
        setSkipWarning(needsSkipConfirmation);
        return;
      }

      setSkipWarning(null);
      setWatchConfirmOpen(false);
      setFileStore((prev) => {
        const existing = prev.tracking[fid];
        if (!existing) return prev;
        return {
          ...prev,
          tracking: {
            ...prev.tracking,
            [fid]: {
              ...existing,
              endPromptHandled: true,
              watchedConfirmed: true,
              providerResults: results,
            },
          },
        };
      });
      announce(`Marked ${rec.match.title} episode ${rec.match.episode} watched`);
    },
    [session?.fileId, announce]
  );

  const handleDismissWatchConfirm = useCallback(() => {
    const fid = session?.fileId;
    setWatchConfirmOpen(false);
    setSkipWarning(null);
    if (!fid) return;
    setFileStore((prev) => {
      const existing = prev.tracking[fid];
      if (!existing) return prev;
      return {
        ...prev,
        tracking: {
          ...prev.tracking,
          [fid]: { ...existing, endPromptHandled: true },
        },
      };
    });
  }, [session?.fileId]);

  const handleRetryProviderSync = useCallback(
    async (providerId: AnimeProviderId) => {
      const fid = session?.fileId;
      if (!fid) return;
      const rec = fileStoreRef.current.tracking[fid];
      if (!rec) return;

      const pendingResults = buildPendingSyncResults(
        providersRef.current,
        rec.providerResults,
        [providerId]
      );
      setFileStore((prev) => {
        const existing = prev.tracking[fid];
        if (!existing) return prev;
        return {
          ...prev,
          tracking: {
            ...prev.tracking,
            [fid]: { ...existing, providerResults: pendingResults },
          },
        };
      });

      const { results } = await syncWithProviders({
        mode: rec.watchedConfirmed ? 'watched' : 'watching',
        match: rec.match,
        configs: providersRef.current,
        adapters: officialAdapters,
        onlyProviders: [providerId],
        existingResults: rec.providerResults,
      });

      setFileStore((prev) => {
        const existing = prev.tracking[fid];
        if (!existing) return prev;
        return {
          ...prev,
          tracking: {
            ...prev.tracking,
            [fid]: { ...existing, providerResults: results },
          },
        };
      });
    },
    [session?.fileId]
  );

  // Touch Surface Pointer Handlers (left brightness, right app volume, horizontal seek, hold-to-speed + drag-up)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isIdle || isMiniPlayer || isLocked || hasOpenOverlay) return;
    // Touch/pen gestures never fight mouse clicks, sliders, controls, or explicit Touch Magnifier mode
    if (e.pointerType === 'mouse') return;
    if (lensActive && prefs.video.magnifierTouchMode) return;
    if (isGestureExcludedTarget(e.target)) return;

    const stage = videoBoxRef.current;
    const snap = controllerRef.current?.getSnapshot();
    if (!stage || !snap) return;

    cancelActiveGesture();
    const rect = stage.getBoundingClientRect();
    gestureStartSnapshotRef.current = {
      brightness: prefsRef.current.video.color.brightness,
      volume: prefsRef.current.audio.volume,
      timeSec: snap.currentTime,
    };

    gestureRef.current = startGestureSequence({
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      stageLeft: rect.left,
      stageWidth: rect.width,
      stageHeight: rect.height,
      currentTimeSec: snap.currentTime,
      durationSec: snap.duration,
      brightness: prefsRef.current.video.color.brightness,
      volume: prefsRef.current.audio.volume,
      playbackRate: snap.playbackRate,
      engine: snap.engine,
    });

    if (prefsRef.current.gestures.holdToSpeed) {
      const startY = e.clientY;
      holdTimerRef.current = window.setTimeout(() => {
        const cur = gestureRef.current;
        const activated = activateHoldSpeedGesture(
          cur,
          prefsRef.current.gestures,
          startY,
          snap.playbackRate
        );
        if (activated.lockedKind === 'hold-speed') {
          gestureRef.current = activated;
          const applied = controllerRef.current?.setTemporaryPlaybackRate(activated.currentValue);
          setActiveGestureHud({
            kind: 'hold-speed',
            label: `${applied?.appliedRate ?? activated.currentValue}× speed`,
            detail: prefsRef.current.gestures.holdSpeedDragUp
              ? `Slide up for up to ${activated.boostMaxRate}×`
              : 'Release to restore',
          });
        }
      }, HOLD_ACTIVATION_MS);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isIdle || isMiniPlayer) return;

    // Desktop mouse pointer updates controls visibility & magnifier position
    if (e.pointerType === 'mouse') {
      const targetEl = e.target as HTMLElement | null;
      const insideTransport = Boolean(targetEl?.closest('[data-testid="transport-bar"]'));
      if (!insideTransport && isControlsFocused) {
        setIsControlsFocused(false);
        const active = document.activeElement as HTMLElement | null;
        if (active && active.closest('[data-testid="transport-bar"]')) {
          active.blur();
        }
      }
      if (!isLocked) bumpActivity();
      if (lensActive && !isLocked) {
        setMagnifierPos({ x: e.clientX, y: e.clientY });
      }
      return;
    }

    const cur = gestureRef.current;
    if (cur.pointerId !== e.pointerId) return;

    const next = advanceGestureMove(cur, {
      clientX: e.clientX,
      clientY: e.clientY,
      settings: prefsRef.current.gestures,
      startBrightness: gestureStartSnapshotRef.current.brightness,
      startVolume: gestureStartSnapshotRef.current.volume,
      startTimeSec: gestureStartSnapshotRef.current.timeSec,
      canControlVolume: true,
    });

    if (next.holdCancelledByMotion && holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    gestureRef.current = next;

    if (next.lockedKind === 'brightness') {
      setCompareBypass(false);
      setPrefs((p) => ({
        ...p,
        video: {
          ...p.video,
          color: { ...p.video.color, preset: 'custom', brightness: next.currentValue },
        },
      }));
      setActiveGestureHud({
        kind: 'brightness',
        label: `Picture brightness ${Math.round(next.currentValue * 100)}%`,
      });
    } else if (next.lockedKind === 'volume') {
      handleVolumeChange(next.currentValue);
      setActiveGestureHud({
        kind: 'volume',
        label: `App volume ${Math.round(next.currentValue * 100)}%`,
      });
    } else if (next.lockedKind === 'seek' && next.previewSeekSec !== null) {
      const sign = next.seekDeltaSec >= 0 ? '+' : '−';
      setActiveGestureHud({
        kind: 'seek',
        label: `${sign}${Math.round(Math.abs(next.seekDeltaSec))}s`,
        detail: formatTime(next.previewSeekSec),
      });
    } else if (next.lockedKind === 'hold-speed') {
      if (Math.abs(next.currentValue - cur.currentValue) > 0.01) {
        const applied = controllerRef.current?.setTemporaryPlaybackRate(next.currentValue);
        setActiveGestureHud({
          kind: 'hold-speed',
          label: `${applied?.appliedRate ?? next.currentValue}× speed`,
          detail: next.boostCapped
            ? `Engine max ${next.boostMaxRate}×`
            : 'Release to restore',
        });
      }
    }
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>, commit: boolean) => {
    const cur = gestureRef.current;
    if (cur.pointerId !== e.pointerId) return;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const result = finishGestureSequence(cur, commit);
    gestureRef.current = createIdleGestureState();
    setActiveGestureHud(null);

    if (result.didGesture) {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 260);
    }

    if (result.restoreRate !== null) {
      controllerRef.current?.setTemporaryPlaybackRate(null);
    }
    if (result.commitSeekSec !== null) {
      controllerRef.current?.seek(result.commitSeekSec).catch(() => {});
    }
  };

  // Global keyboard shortcuts (suppressed in inputs/dialogs/remapping & while Screen Lock is active)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isRemappingShortcut) return;

      const binding = eventToBinding(e);
      const curPrefs = prefsRef.current;

      // Allow the Shortcuts overlay toggle binding to close the overlay even while its auto-focused search input is active
      // (when search is empty, or when bound to Ctrl/Alt/Meta/Function keys so typing queries is never interrupted).
      if (
        activeMenu === 'shortcuts' &&
        binding &&
        binding === curPrefs.shortcuts.openShortcutsOverlay &&
        e.target instanceof HTMLInputElement &&
        e.target.dataset.testid === 'shortcuts-search-input'
      ) {
        const usesNonTextKey =
          e.ctrlKey || e.altKey || e.metaKey || /^F\d{1,2}$/.test(e.code);
        if (e.target.value.length === 0 || usesNonTextKey) {
          if (e.repeat) return;
          e.preventDefault();
          setActiveMenu(null);
          return;
        }
      }

      if (isEditableEventTarget(e.target)) return;

      // Escape cleanly exits Full-Window theater mode when no menu, modal, or lock is active
      if (
        !e.defaultPrevented &&
        e.key === 'Escape' &&
        isFullWindow &&
        !activeMenu &&
        !isLocked &&
        pendingResume === null &&
        !watchConfirmOpen &&
        !continueCarouselOpen
      ) {
        e.preventDefault();
        setIsFullWindow(false);
        announce('Exited full-window mode');
        return;
      }

      const action = matchShortcutAction(binding, curPrefs.shortcuts, {
        schoolModeEnabled: curPrefs.schoolMode.enabled,
        panicShortcutEnabled: curPrefs.schoolMode.enablePanicShortcut,
      });

      if (!action || !binding) return;

      const showShortcutHud = curPrefs.video.showShortcutOverlay;

      // Panic works even while locked or menus are open when School Mode is active
      if (action === 'panic') {
        e.preventDefault();
        flashShortcutOverlay('panic', binding, 'Redirecting');
        handlePanicRedirect();
        return;
      }

      // Toggle Lock shortcut works while locked too (implements keyboard two-activation unlock!)
      if (action === 'toggleLock') {
        const snap = controllerRef.current?.getSnapshot();
        if (!snap || snap.status === 'idle' || isMiniPlayer) return;
        e.preventDefault();
        const lockDetail =
          lockState.phase === 'unlocked'
            ? 'Locked'
            : lockState.phase === 'locked'
              ? 'Press again to unlock'
              : 'Unlocked';
        handleActivateLock();
        flashShortcutOverlay('toggleLock', binding, lockDetail);
        return;
      }

      // Suppress ALL other playback shortcuts while Screen Lock is active!
      if (isLocked) return;

      // Suppress regular player shortcuts while a modal dialog is open
      if (
        activeMenu === 'settings' ||
        pendingResume !== null ||
        watchConfirmOpen ||
        continueCarouselOpen
      ) {
        return;
      }

      // Keyboard Shortcuts overlay toggle works from BOTH Home screen and active playback!
      if (action === 'openShortcutsOverlay') {
        if (e.repeat) return;
        e.preventDefault();
        setActiveMenu((m) => (m === 'shortcuts' ? null : 'shortcuts'));
        return;
      }

      if (activeMenu === 'shortcuts') {
        return;
      }

      const def = SHORTCUT_DEFINITIONS.find((d) => d.id === action);
      if (e.repeat && !def?.allowRepeat) return;

      const ctrl = controllerRef.current;
      const snap = ctrl?.getSnapshot();
      if (!ctrl || !snap || snap.status === 'idle') return;

      e.preventDefault();
      bumpActivity();

      switch (action) {
        case 'playPause':
        case 'playPauseAlt': {
          const willPlay = snap.status !== 'playing';
          ctrl.togglePlay().catch(() => {});
          if (!showShortcutHud) {
            flashHud(willPlay ? 'play' : 'pause', willPlay ? 'Play' : 'Pause');
          }
          flashShortcutOverlay(action, binding, willPlay ? 'Playing' : 'Paused');
          break;
        }
        case 'seekBackShort': {
          const target = Math.max(0, snap.currentTime - 5);
          ctrl.seek(target).catch(() => {});
          if (!showShortcutHud) flashHud('back', '−5s');
          flashShortcutOverlay(action, binding, `−5s · ${formatTime(target)}`);
          break;
        }
        case 'seekForwardShort': {
          const target = snap.duration > 0 ? Math.min(snap.duration, snap.currentTime + 5) : snap.currentTime + 5;
          ctrl.seek(target).catch(() => {});
          if (!showShortcutHud) flashHud('fwd', '+5s');
          flashShortcutOverlay(action, binding, `+5s · ${formatTime(target)}`);
          break;
        }
        case 'seekBackLong': {
          const target = Math.max(0, snap.currentTime - 10);
          ctrl.seek(target).catch(() => {});
          if (!showShortcutHud) flashHud('back', '−10s');
          flashShortcutOverlay(action, binding, `−10s · ${formatTime(target)}`);
          break;
        }
        case 'seekForwardLong': {
          const target = snap.duration > 0 ? Math.min(snap.duration, snap.currentTime + 10) : snap.currentTime + 10;
          ctrl.seek(target).catch(() => {});
          if (!showShortcutHud) flashHud('fwd', '+10s');
          flashShortcutOverlay(action, binding, `+10s · ${formatTime(target)}`);
          break;
        }
        case 'volumeUp': {
          const next = Math.min(1, curPrefs.audio.volume + 0.05);
          handleVolumeChange(next);
          const pct = `${Math.round(next * 100)}%`;
          if (!showShortcutHud) flashHud('vol', pct);
          flashShortcutOverlay(action, binding, pct);
          break;
        }
        case 'volumeDown': {
          const next = Math.max(0, curPrefs.audio.volume - 0.05);
          handleVolumeChange(next);
          const pct = `${Math.round(next * 100)}%`;
          if (!showShortcutHud) flashHud('vol', pct);
          flashShortcutOverlay(action, binding, pct);
          break;
        }
        case 'mute': {
          const willMute = !curPrefs.audio.muted;
          handleToggleMute();
          flashShortcutOverlay(
            action,
            binding,
            willMute ? 'Muted' : `Unmuted · ${Math.round(curPrefs.audio.volume * 100)}%`
          );
          break;
        }
        case 'fullscreen': {
          const entering = !document.fullscreenElement && !isFullWindow;
          handleToggleFullscreen();
          flashShortcutOverlay(action, binding, entering ? 'Fullscreen On' : 'Fullscreen Off');
          break;
        }
        case 'toggleSubtitles': {
          if (snap.activeSubtitleTrackId) {
            handleSelectSubtitleTrack(null);
            if (!showShortcutHud) flashHud('sub', 'Subtitles off');
            flashShortcutOverlay(action, binding, 'Subtitles Off');
          } else if (snap.subtitleTracks.length > 0) {
            handleSelectSubtitleTrack(snap.subtitleTracks[0].id);
            if (!showShortcutHud) flashHud('sub', 'Subtitles on');
            flashShortcutOverlay(action, binding, snap.subtitleTracks[0].label);
          } else {
            setSubtitleMenuView('tracks');
            setActiveMenu('subtitles');
            flashShortcutOverlay(action, binding, 'Track Picker');
          }
          break;
        }
        case 'openAudioMenu': {
          const willOpen = activeMenu !== 'audio';
          setActiveMenu((m) => (m === 'audio' ? null : 'audio'));
          flashShortcutOverlay(action, binding, willOpen ? 'Audio Menu Open' : 'Closed');
          break;
        }
        case 'toggleZoom': {
          const nextFit = curPrefs.video.fitMode === 'zoom' ? 'fit' : 'zoom';
          const zoomText =
            nextFit === 'zoom' ? `Zoom ${Math.round(curPrefs.video.zoomAmount * 100)}%` : 'Fit';
          setPrefs((p) => ({ ...p, video: { ...p.video, fitMode: nextFit } }));
          if (!showShortcutHud) flashHud('zoom', zoomText);
          flashShortcutOverlay(action, binding, zoomText);
          break;
        }
        case 'toggleFps': {
          const nextFps = !curPrefs.video.fpsOverlay;
          setPrefs((p) => ({
            ...p,
            video: { ...p.video, fpsOverlay: nextFps },
          }));
          flashShortcutOverlay(action, binding, nextFps ? 'FPS On' : 'FPS Off');
          break;
        }
        case 'toggleTranscript': {
          const isOpen = activeMenu === 'subtitles' && subtitleMenuView === 'transcript';
          if (isOpen) {
            setActiveMenu(null);
          } else {
            setSubtitleMenuView('transcript');
            setActiveMenu('subtitles');
          }
          flashShortcutOverlay(action, binding, isOpen ? 'Closed' : 'Transcript Open');
          break;
        }
        case 'speedDown': {
          const next = stepPlaybackRate(snap.actualPlaybackRate, 'down', snap.engine);
          handlePlaybackRateChange(next);
          flashShortcutOverlay(action, binding, `${next}×`);
          break;
        }
        case 'speedUp': {
          const next = stepPlaybackRate(snap.actualPlaybackRate, 'up', snap.engine);
          handlePlaybackRateChange(next);
          flashShortcutOverlay(action, binding, `${next}×`);
          break;
        }
        case 'addBookmark':
          handleAddBookmark();
          flashShortcutOverlay(action, binding, `Saved at ${formatTime(snap.currentTime)}`);
          break;
        case 'prevBookmark': {
          const fileBookmarks = snap.fileId ? fileStoreRef.current.bookmarks[snap.fileId] ?? [] : [];
          const step = resolveBookmarkStepTarget(fileBookmarks, snap.currentTime, 'prev');
          if (!step) {
            const msg = fileBookmarks.length === 0 ? 'No bookmarks' : 'First bookmark';
            if (!showShortcutHud) flashHud('bookmark', msg);
            flashShortcutOverlay(action, binding, msg);
            break;
          }
          ctrl.seek(step.bookmark.timeSec).catch(() => {});
          bumpActivity();
          if (!showShortcutHud) flashHud('bookmark', step.bookmark.label);
          flashShortcutOverlay(
            action,
            binding,
            `${formatTime(step.bookmark.timeSec)} · ${step.bookmark.label}`
          );
          announce(
            `Bookmark ${step.index + 1} of ${step.total}: ${step.bookmark.label} at ${formatTime(
              step.bookmark.timeSec
            )}`
          );
          break;
        }
        case 'nextBookmark': {
          const fileBookmarks = snap.fileId ? fileStoreRef.current.bookmarks[snap.fileId] ?? [] : [];
          const step = resolveBookmarkStepTarget(fileBookmarks, snap.currentTime, 'next');
          if (!step) {
            const msg = fileBookmarks.length === 0 ? 'No bookmarks' : 'Last bookmark';
            if (!showShortcutHud) flashHud('bookmark', msg);
            flashShortcutOverlay(action, binding, msg);
            break;
          }
          ctrl.seek(step.bookmark.timeSec).catch(() => {});
          bumpActivity();
          if (!showShortcutHud) flashHud('bookmark', step.bookmark.label);
          flashShortcutOverlay(
            action,
            binding,
            `${formatTime(step.bookmark.timeSec)} · ${step.bookmark.label}`
          );
          announce(
            `Bookmark ${step.index + 1} of ${step.total}: ${step.bookmark.label} at ${formatTime(
              step.bookmark.timeSec
            )}`
          );
          break;
        }
        case 'goToTime': {
          const willOpen = activeMenu !== 'gototime';
          setActiveMenu((m) => (m === 'gototime' ? null : 'gototime'));
          flashShortcutOverlay(action, binding, willOpen ? 'Jump to Time' : 'Closed');
          break;
        }
        case 'frameStepBack':
          handleFrameStep(-1, binding);
          break;
        case 'frameStepForward':
          handleFrameStep(1, binding);
          break;
        case 'prevChapter': {
          const chapters = normalizeChaptersForDisplay(
            snap.chapters,
            snap.duration,
            snap.skipCues
          );
          const step = resolveChapterStepTarget(chapters, snap.currentTime, 'prev');
          if (!step) {
            if (!showShortcutHud) flashHud('back', 'No chapters');
            flashShortcutOverlay(action, binding, 'No chapters');
            break;
          }
          ctrl.seek(step.chapter.start).catch(() => {});
          const detail = step.restartedCurrent
            ? `Restart · ${step.chapter.title}`
            : step.chapter.title;
          if (!showShortcutHud) flashHud('back', step.chapter.title);
          flashShortcutOverlay(action, binding, detail);
          announce(`Chapter ${step.chapter.index + 1}: ${step.chapter.title}`);
          break;
        }
        case 'nextChapter': {
          const chapters = normalizeChaptersForDisplay(
            snap.chapters,
            snap.duration,
            snap.skipCues
          );
          const step = resolveChapterStepTarget(chapters, snap.currentTime, 'next');
          if (!step) {
            const msg = chapters.length === 0 ? 'No chapters' : 'Last chapter';
            if (!showShortcutHud) flashHud('fwd', msg);
            flashShortcutOverlay(action, binding, msg);
            break;
          }
          ctrl.seek(step.chapter.start).catch(() => {});
          if (!showShortcutHud) flashHud('fwd', step.chapter.title);
          flashShortcutOverlay(action, binding, step.chapter.title);
          announce(`Chapter ${step.chapter.index + 1}: ${step.chapter.title}`);
          break;
        }
        case 'prevEpisode': {
          const queue = episodeQueueRef.current;
          const idx = currentEpisodeIndexRef.current;
          if (queue.length === 0 || idx <= 0) {
            const msg = queue.length === 0 ? 'No playlist' : 'First episode';
            if (!showShortcutHud) flashHud('playlist', msg);
            flashShortcutOverlay(action, binding, msg);
            break;
          }
          const prevItem = queue[idx - 1];
          handleSelectEpisode(idx - 1);
          const label =
            prevItem.episodeBadge && !prevItem.displayLabel.includes(prevItem.episodeBadge)
              ? `${prevItem.episodeBadge} · ${prevItem.displayLabel}`
              : prevItem.displayLabel;
          if (!showShortcutHud) flashHud('playlist', prevItem.episodeBadge ?? 'Previous episode');
          flashShortcutOverlay(action, binding, label);
          break;
        }
        case 'nextEpisode': {
          const queue = episodeQueueRef.current;
          const idx = currentEpisodeIndexRef.current;
          if (queue.length === 0 || idx < 0 || idx >= queue.length - 1) {
            const msg = queue.length === 0 ? 'No playlist' : 'Last episode';
            if (!showShortcutHud) flashHud('playlist', msg);
            flashShortcutOverlay(action, binding, msg);
            break;
          }
          const nextItem = queue[idx + 1];
          handleSelectEpisode(idx + 1);
          const label =
            nextItem.episodeBadge && !nextItem.displayLabel.includes(nextItem.episodeBadge)
              ? `${nextItem.episodeBadge} · ${nextItem.displayLabel}`
              : nextItem.displayLabel;
          if (!showShortcutHud) flashHud('playlist', nextItem.episodeBadge ?? 'Next episode');
          flashShortcutOverlay(action, binding, label);
          break;
        }
        case 'captureFrame':
          handleCaptureFrame(binding);
          break;
        case 'abLoop':
          handleCycleAbLoop(binding);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isRemappingShortcut,
    isLocked,
    lockState.phase,
    isFullWindow,
    isMiniPlayer,
    activeMenu,
    subtitleMenuView,
    pendingResume,
    watchConfirmOpen,
    continueCarouselOpen,
    bumpActivity,
    flashHud,
    flashShortcutOverlay,
    announce,
    handlePanicRedirect,
    handleActivateLock,
    handleVolumeChange,
    handleToggleMute,
    handleToggleFullscreen,
    handleSelectSubtitleTrack,
    handleSelectEpisode,
    handlePlaybackRateChange,
    handleAddBookmark,
    handleFrameStep,
    handleCaptureFrame,
    handleCycleAbLoop,
  ]);

  const anyTrackerEnabled = providers.anilist.enabled || providers.mal.enabled;
  const currentTrackingRecord = session?.fileId
    ? fileStore.tracking[session.fileId] ?? null
    : null;
  const animeSyncBadgeState = useMemo(
    () =>
      computeAnimeSyncBadgeState({
        providers,
        trackingRecord: currentTrackingRecord,
        isLikelyAnime: Boolean(
          parsedFilename?.isLikelyAnime || parsedFilename?.episode != null
        ),
      }),
    [providers, currentTrackingRecord, parsedFilename?.isLikelyAnime, parsedFilename?.episode]
  );
  const sameShowFallback = useMemo(
    () => buildSameShowFallback(fileStore.lastConfirmedAnime),
    [fileStore.lastConfirmedAnime]
  );

  const animeSuggestionText = useMemo(() => {
    if (
      !anyTrackerEnabled ||
      !session ||
      session.status === 'idle' ||
      session.status === 'opening' ||
      session.status === 'error' ||
      currentTrackingRecord ||
      animeSuggestionDismissed ||
      pendingResume !== null ||
      activeMenu !== null ||
      isMiniPlayer ||
      isLocked
    ) {
      return null;
    }
    if (parsedFilename && parsedFilename.isLikelyAnime && parsedFilename.cleanedTitle) {
      return `Detected: ${parsedFilename.cleanedTitle}${
        parsedFilename.episode !== null ? ` · Ep ${parsedFilename.episode}` : ''
      }`;
    }
    if (sameShowFallback) {
      return `Continue ${sameShowFallback.title}${
        sameShowFallback.suggestedEpisode !== null
          ? ` (Ep ${sameShowFallback.suggestedEpisode})`
          : ''
      }?`;
    }
    return 'Match this file to an anime title';
  }, [
    anyTrackerEnabled,
    session,
    currentTrackingRecord,
    animeSuggestionDismissed,
    pendingResume,
    activeMenu,
    isMiniPlayer,
    isLocked,
    parsedFilename,
    sameShowFallback,
  ]);

  // Video framing, rotation, and zoom transform
  const videoFitClass = useMemo(() => {
    switch (prefs.video.fitMode) {
      case 'fill':
        return 'w-full h-full object-cover';
      case 'stretch':
        return 'w-full h-full object-fill';
      case 'zoom':
      case 'fit':
      default:
        return 'w-full h-full object-contain';
    }
  }, [prefs.video.fitMode]);

  const appliedZoomScale =
    dimensionsReady && prefs.video.fitMode === 'zoom' ? prefs.video.zoomAmount : 1;

  // True nonlinear Gamma via SVG filter `#hp-video-gamma` on raw video elements ONLY (never captions!)
  const videoColorFilter = useMemo(
    () =>
      buildVideoColorFilterCss(prefs.video.color, {
        bypass: compareBypass,
      }),
    [prefs.video.color, compareBypass]
  );

  const isIdle = !session || session.status === 'idle';
  const anime4kActive = session?.diagnostics.anime4kStatus === 'active' && !compareBypass;
  const basicTextSubtitlesEnabled =
    !isMiniPlayer &&
    Boolean(session?.activeSubtitleTrackId) &&
    session?.subtitleRenderMode !== 'libass-wasm' &&
    session?.subtitleRenderMode !== 'image';
  const basicSubtitleContextKey = `${session?.fileId ?? ''}:${session?.activeSubtitleTrackId ?? ''}:${session?.subtitleRenderMode ?? 'off'}`;

  const normalizedChapters = useMemo(
    () =>
      normalizeChaptersForDisplay(
        session?.chapters ?? [],
        session?.duration ?? 0,
        session?.skipCues ?? []
      ),
    [session?.chapters, session?.duration, session?.skipCues]
  );

  const activeSkipCue = useMemo(() => {
    if (!prefs.video.showSkipCues || !session || isIdle || isMiniPlayer || isLocked) {
      return null;
    }
    return findActiveSkipCue(session.skipCues, session.currentTime);
  }, [prefs.video.showSkipCues, session, isIdle, isMiniPlayer, isLocked]);

  const showBatteryOverlay =
    prefs.video.showBatteryOverlay && (isFullscreen || isFullWindow) && !isMiniPlayer && !isIdle;

  // Web Battery Status API subscription: active strictly when video is in fullscreen or full-window mode
  useEffect(() => {
    if (!showBatteryOverlay || typeof navigator === 'undefined') {
      setBatteryStatus((prev) => (prev === null ? prev : null));
      return;
    }

    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery !== 'function') {
      setBatteryStatus((prev) => (prev === null ? prev : null));
      return;
    }

    let cancelled = false;
    let manager: BatteryManagerLike | null = null;

    const syncBattery = () => {
      if (!manager || cancelled) return;
      const reading = normalizeBatteryReading(manager.level, manager.charging);
      setBatteryStatus((prev) => {
        if (!reading) return prev === null ? prev : null;
        if (prev && prev.levelPct === reading.levelPct && prev.charging === reading.charging) {
          return prev;
        }
        return reading;
      });
    };

    nav
      .getBattery()
      .then((bat) => {
        if (cancelled) return;
        manager = bat;
        syncBattery();
        bat.addEventListener('levelchange', syncBattery);
        bat.addEventListener('chargingchange', syncBattery);
      })
      .catch(() => {
        if (!cancelled) {
          setBatteryStatus((prev) => (prev === null ? prev : null));
        }
      });

    return () => {
      cancelled = true;
      if (manager) {
        manager.removeEventListener('levelchange', syncBattery);
        manager.removeEventListener('chargingchange', syncBattery);
      }
    };
  }, [showBatteryOverlay]);

  const batteryBadgeVisible = showBatteryOverlay && batteryStatus !== null;

  const stageTransformStyle = useMemo(() => {
    const parts: string[] = [];
    if (appliedZoomScale !== 1) parts.push(`scale(${appliedZoomScale})`);
    if (prefs.video.rotationDeg !== 0) parts.push(`rotate(${prefs.video.rotationDeg}deg)`);
    return parts.length > 0 ? parts.join(' ') : undefined;
  }, [appliedZoomScale, prefs.video.rotationDeg]);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setPrefersReducedMotion(mql.matches);
    handleChange();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, []);

  const playerStageLayout = useMemo(
    () =>
      computePlayerStageLayout(activeMenu, {
        viewportWidth,
        isMiniPlayer,
        isIdle,
        reducedMotion: prefersReducedMotion,
      }),
    [activeMenu, viewportWidth, isMiniPlayer, isIdle, prefersReducedMotion]
  );

  const stageOverlayTransition = useMemo(
    () => getStageOverlayTransition(prefersReducedMotion),
    [prefersReducedMotion]
  );

  const miniPlayerLayoutTransition = useMemo(
    () => getMiniPlayerLayoutTransition(prefersReducedMotion),
    [prefersReducedMotion]
  );

  const fullWindowStageTransition = useMemo(
    () => getFullWindowStageTransition(prefersReducedMotion),
    [prefersReducedMotion]
  );

  const stageMode = useMemo(
    () => resolvePlayerStageMode({ isMiniPlayer, isFullWindow, isFullscreen }),
    [isMiniPlayer, isFullWindow, isFullscreen]
  );

  const stageShellMotion = useMemo(
    () => getStageModeShellMotionSpec(stageMode, prefersReducedMotion),
    [stageMode, prefersReducedMotion]
  );

  const idleBackdropMotion = useMemo(
    () => getIdleBackdropMotionSpec(isMiniPlayer, prefersReducedMotion),
    [isMiniPlayer, prefersReducedMotion]
  );

  // Reset auto-expand Sleep Quick-Settings flag once VideoMenu closes
  useEffect(() => {
    if (activeMenu !== 'video' && videoMenuOpenSleep) {
      setVideoMenuOpenSleep(false);
    }
  }, [activeMenu, videoMenuOpenSleep]);

  // Smooth critically-damped spring scale settle when entering or exiting Full-Window / Fullscreen
  useEffect(() => {
    const nextFullWin = isFullWindow || isFullscreen;
    const prevFullWin = prevFullWindowModeRef.current;
    prevFullWindowModeRef.current = nextFullWin;

    const impulse = getFullWindowScaleImpulse(prevFullWin, nextFullWin, {
      isIdle,
      isMiniPlayer,
      reducedMotion: prefersReducedMotion,
    });
    if (impulse === 1) {
      stageScalePulse.set(1);
      return;
    }
    stageScalePulse.set(impulse);
    const controls = animate(stageScalePulse, 1, fullWindowStageTransition);
    return () => controls.stop();
  }, [
    isFullWindow,
    isFullscreen,
    isIdle,
    isMiniPlayer,
    prefersReducedMotion,
    fullWindowStageTransition,
    stageScalePulse,
  ]);

  useEffect(() => {
    if (isIdle || isMiniPlayer) {
      setIsControlsHovered(false);
      setIsControlsFocused(false);
    }
    if (!isMiniPlayer) {
      miniDragX.set(0);
      miniDragY.set(0);
    }
  }, [isIdle, isMiniPlayer, miniDragX, miniDragY]);

  const topChromeMotion = useMemo(
    () => getTopChromeMotionSpec(effectiveControlsVisible, prefersReducedMotion),
    [effectiveControlsVisible, prefersReducedMotion]
  );

  const hideStageCursor = shouldHideStageCursor({
    isIdle,
    isMiniPlayer,
    isLocked,
    isPlaying: session?.status === 'playing',
    effectiveControlsVisible,
    hasOpenOverlay,
    magnifierActive: magnifierPos !== null,
  });

  return (
    <MotionConfig reducedMotion="user">
    <div
      ref={stageRootRef}
      data-status={session?.status ?? 'idle'}
      data-locked={isLocked ? 'true' : 'false'}
      data-mini-player={isMiniPlayer ? 'true' : 'false'}
      data-full-window={isFullWindow ? 'true' : 'false'}
      data-stage-mode={stageMode}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative flex h-dvh w-screen overflow-hidden bg-[#030712] text-[#F8FAFC] select-none ${
        isFullWindow ? 'fixed inset-0 z-50' : ''
      }`}
    >
      <VideoColorTransfer id="hp-video-gamma" color={prefs.video.color} />

      {/* Visually hidden live region for screen reader announcements */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Persistent hidden file inputs */}
      <input
        ref={fileInputRef}
        type="file"
        data-testid="media-file-input"
        accept={appleMobile ? undefined : '.mkv,.mp4,.m4v,.webm,.mov,.avi,.ts,.m2ts,.ogm,video/*'}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f && (isPlayableVideoFilename(f.name) || f.type.startsWith('video/'))) {
            pendingContinueSeekRef.current = null;
            handleOpenFile(f);
          } else if (f) {
            const message = 'Choose a video file such as MKV, MP4 or WebM.';
            setHomeFolderNotice(message);
            flashPipNote(message);
          }
          e.target.value = '';
        }}
      />

      <input
        ref={folderInputRef}
        type="file"
        data-testid="media-folder-input"
        // @ts-expect-error non-standard folder selection attribute supported in Chromium/WebKit
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            const entries: RawFolderFileEntry[] = files.map((file) => ({
              file,
              relativePath:
                (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
            }));
            ingestEpisodeEntries(
              entries,
              'input',
              undefined,
              undefined,
              pendingReconnectFolderRef.current
            );
          }
          e.target.value = '';
        }}
      />

      <input
        ref={multiFileInputRef}
        type="file"
        data-testid="media-multi-file-input"
        multiple
        accept={appleMobile ? undefined : '.mkv,.mp4,.m4v,.webm,.mov,.avi,.ts,.m2ts,.ogm,.ass,.ssa,.srt,.vtt,video/*'}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            if (appendTempPlaylistRef.current) {
              appendTempPlaylistRef.current = false;
              handleDropFiles(files, true).catch(() => {});
            } else if (!pendingReconnectFolderRef.current) {
              handleDropFiles(files, false).catch(() => {});
            } else {
              const entries: RawFolderFileEntry[] = files.map((file) => ({
                file,
                relativePath:
                  (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
              }));
              ingestEpisodeEntries(
                entries,
                'multi-file',
                undefined,
                undefined,
                pendingReconnectFolderRef.current
              );
            }
          }
          e.target.value = '';
        }}
      />

      {/* Primary Column */}
      <div className="relative flex-1 min-w-0 h-full flex flex-col">
        {/* Home / Idle View (glides smoothly in and out behind floating In-Page Mini-Player & entering video stage without taking flex height during exit) */}
        <AnimatePresence initial={false}>
          {(isIdle || isMiniPlayer) && (
            <motion.div
              key="idle-backdrop-surface"
              data-testid="idle-backdrop-surface"
              initial={idleBackdropMotion.initial}
              animate={idleBackdropMotion.animate}
              exit={idleBackdropMotion.exit}
              transition={idleBackdropMotion.transition}
              className="absolute inset-0 z-0 flex flex-col"
            >
              <IdleStage
                isDragOver={isDragOver}
                dragFileCount={dragFileCount}
                isMiniPlayer={isMiniPlayer}
                recentlyWatched={recentlyWatched}
                recentFolders={recentFolders}
                folderNotice={homeFolderNotice}
                linkError={homeLinkError}
                torrentBridgeUrl={prefs.video.torrentBridgeUrl}
                inspectedMagnet={inspectedMagnet}
                onOpenFileClick={triggerFilePicker}
                onOpenFolderClick={handleOpenFolderClick}
                onImportMultipleClick={handleImportMultipleClick}
                onDropFiles={(files) => {
                  dragDepthRef.current = 0;
                  setIsDragOver(false);
                  setDragFileCount(0);
                  handleDropFiles(files, false).catch(() => {});
                }}
                onDropFolderEntries={(entries, rootName, subtitleEntries) => {
                  dragDepthRef.current = 0;
                  setIsDragOver(false);
                  setDragFileCount(0);
                  ingestEpisodeEntries(
                    entries,
                    'input',
                    rootName,
                    undefined,
                    null,
                    subtitleEntries
                  ).catch(() => {});
                }}
                onOpenMediaLink={(raw, fileIndex) => {
                  handleOpenMediaLink(raw, undefined, fileIndex ?? 0);
                }}
                onOpenTorrentFile={(f) => {
                  handleOpenTorrentFile(f);
                }}
                onPlayResolvedTorrentStream={(streamUrl, displayName, magnetUri) => {
                  const parsed = parseMediaLinkInput(streamUrl);
                  if (parsed.kind === 'http-media') {
                    handleOpenUrlStream(parsed.url, {
                      displayName,
                      sourceKind: 'url',
                      sourceUrl: parsed.url,
                    }).catch(() => {});
                  } else {
                    setHomeLinkError(
                      parsed.kind === 'invalid'
                        ? parsed.reason
                        : `Could not open resolved link for ${magnetUri}`
                    );
                  }
                }}
                onSaveTorrentBridgeUrl={(bridgeTemplate) => {
                  setPrefs((p) => ({
                    ...p,
                    video: { ...p.video, torrentBridgeUrl: bridgeTemplate.trim() },
                  }));
                }}
                onSaveMagnetToContinueWatching={handleSaveMagnetToContinueWatching}
                onDismissInspectedMagnet={() => setInspectedMagnet(null)}
                onOpenRecentlyWatched={handleOpenRecentlyWatched}
                onOpenContinueCarousel={(initialId) => {
                  setContinueCarouselInitialId(initialId ?? recentlyWatched[0]?.record.fileId ?? null);
                  setContinueCarouselOpen(true);
                }}
                onRemoveRecentlyWatched={handleRemoveRecentlyWatched}
                onOpenRecentFolder={handleOpenRecentFolder}
                onRemoveRecentFolder={handleRemoveRecentFolder}
                onOpenShortcuts={() => {
                  setActiveMenu((m) => (m === 'shortcuts' ? null : 'shortcuts'));
                }}
                onOpenSettings={() => {
                  setSettingsTab('gestures');
                  setActiveMenu('settings');
                }}
                proxyHint={proxyInfo.hint}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single Mounted Video Stage (reused identically for Standard, Full-Window, AND In-Page Mini-Player — zero duplicate audio!) */}
        <motion.div
          ref={handleVideoStageRef}
          layout={!prefersReducedMotion && !isIdle}
          layoutDependency={`${isMiniPlayer}:${isFullWindow}:${miniPlayerCorner}`}
          animate={stageShellMotion.animate}
          transition={stageShellMotion.transition}
          drag={isMiniPlayer && !prefersReducedMotion}
          dragMomentum={false}
          dragElastic={0.14}
          whileDrag={{ scale: 1.025 }}
          onDragStart={() => {
            suppressMiniClickRef.current = true;
          }}
          onDragEnd={(_, info) => {
            const rect = videoBoxRef.current?.getBoundingClientRect();
            if (rect) {
              const nextCorner = resolveMiniPlayerSnapCorner({
                centerX: rect.left + rect.width / 2,
                centerY: rect.top + rect.height / 2,
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
                velocityX: info.velocity.x,
                velocityY: info.velocity.y,
              });
              const targetAnchor = computeMiniPlayerCornerAnchor(
                nextCorner,
                rect.width,
                rect.height,
                window.innerWidth,
                window.innerHeight
              );
              const startOffsetX = rect.left - targetAnchor.left;
              const startOffsetY = rect.top - targetAnchor.top;
              setMiniPlayerCorner(nextCorner);
              miniDragX.set(startOffsetX);
              miniDragY.set(startOffsetY);
              const springCfg =
                miniPlayerLayoutTransition.type === 'spring'
                  ? miniPlayerLayoutTransition
                  : { type: 'tween' as const, duration: 0.08, ease: LAYOUT_SETTLE_EASE };
              animate(miniDragX, 0, {
                ...springCfg,
                ...(springCfg.type === 'spring' ? { velocity: info.velocity.x } : {}),
              });
              animate(miniDragY, 0, {
                ...springCfg,
                ...(springCfg.type === 'spring' ? { velocity: info.velocity.y } : {}),
              });
            }
            window.setTimeout(() => {
              suppressMiniClickRef.current = false;
            }, 140);
          }}
          data-testid="video-stage"
          data-cursor-hidden={hideStageCursor ? 'true' : 'false'}
          data-mini-corner={isMiniPlayer ? miniPlayerCorner : undefined}
          data-stage-mode={stageMode}
          data-full-window={isFullWindow ? 'true' : 'false'}
          data-stage-motion={prefersReducedMotion ? 'reduced' : 'spring'}
          style={{
            x: miniDragX,
            y: miniDragY,
            scale: stageScalePulse,
          }}
          onContextMenu={(e) => {
            if (isIdle || isMiniPlayer || isLocked || hasOpenOverlay) return;
            const target = e.target as HTMLElement;
            if (target.closest('button, a, input, textarea, [role="slider"], [data-no-gesture]:not([data-testid="magnifier-touch-surface"])')) return;
            e.preventDefault();
            toggleLens({ x: e.clientX, y: e.clientY });
          }}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={(e) => handleStagePointerEnd(e, true)}
          onPointerCancel={(e) => handleStagePointerEnd(e, false)}
          onPointerLeave={() => {
            setMagnifierPos(null);
          }}
          onDoubleClick={(e) => {
            if (!isMiniPlayer) return;
            const targetEl = e.target as HTMLElement | null;
            if (targetEl?.closest('button, [role="slider"]')) return;
            setMiniPlayerHovered(false);
            setMiniPlayerFocused(false);
            setIsMiniPlayer(false);
            bumpActivity();
          }}
          onClick={(e) => {
            if (isIdle || isMiniPlayer || isLocked || suppressNextClickRef.current) return;
            if (e.target !== e.currentTarget) return;
            if (viewportWidth < 768) {
              if (effectiveControlsVisible) {
                if (hideControlsTimerRef.current !== null) {
                  window.clearTimeout(hideControlsTimerRef.current);
                  hideControlsTimerRef.current = null;
                }
                setIsControlsHovered(false);
                setIsControlsFocused(false);
                setControlsVisible(false);
              } else {
                bumpActivity();
              }
            } else {
              controllerRef.current?.togglePlay().catch(() => {});
              flashHud(
                session?.status === 'playing' ? 'pause' : 'play',
                session?.status === 'playing' ? 'Pause' : 'Play'
              );
            }
          }}
          className={
            isIdle
              ? 'hidden'
              : isMiniPlayer
                ? `fixed ${getMiniPlayerCornerClasses(miniPlayerCorner)} z-45 w-[260px] sm:w-[340px] md:w-[360px] aspect-video overflow-hidden bg-[#030712] flex items-center justify-center cursor-grab active:cursor-grabbing`
                : `relative z-10 flex-1 min-h-0 w-full overflow-hidden bg-[#030712] flex items-center justify-center touch-none ${
                    hideStageCursor ? 'cursor-none' : ''
                  }`
          }
        >
          {/* Coordinated spring-physics spatial layout plane (subtly recedes when toggling to settings/menus) */}
          <motion.div
            data-testid="player-layout-plane"
            data-layout-state={playerStageLayout.surfaceKind}
            data-layout-recessed={playerStageLayout.isRecessed ? 'true' : 'false'}
            initial={false}
            animate={{
              x: playerStageLayout.translateX,
              y: playerStageLayout.translateY,
              scale: playerStageLayout.scale,
              borderRadius: playerStageLayout.borderRadiusPx,
            }}
            transition={stageOverlayTransition}
            className={`hp-player-layout-plane relative w-full h-full flex items-center justify-center overflow-hidden pointer-events-none ${
              playerStageLayout.isRecessed && !isMiniPlayer
                ? 'ring-1 ring-inset ring-[rgba(186,230,253,0.12)] shadow-[0_24px_64px_rgba(0,0,0,0.65)]'
                : ''
            }`}
          >
            {/* Scaled & rotated framing stage (video + Anime4K + libass captions transform coherently) */}
            <div
              key={surfaceKey}
              data-testid="video-framing-stage"
              data-fit-mode={prefs.video.fitMode}
              data-zoom-scale={appliedZoomScale.toFixed(2)}
              style={{
                transform: stageTransformStyle,
              }}
              className={`hp-video-stage-transform relative w-full h-full flex items-center justify-center pointer-events-none ${
                isZoomDragging ? 'is-dragging' : ''
              }`}
            >
              {/* MoviPlayer WebGL / 2D Canvas */}
              <canvas
                ref={moviCanvasRef}
                data-testid="movi-canvas"
                style={{ filter: videoColorFilter }}
                className={`${videoFitClass} ${
                  session?.engine === 'movi' && !anime4kActive ? 'block' : 'hidden'
                }`}
              />

              {/* Native HTMLVideoElement fast path */}
              <video
                ref={nativeVideoRef}
                data-testid="native-video"
                playsInline
                style={{ filter: videoColorFilter }}
                className={`${videoFitClass} ${
                  session?.engine === 'native' && !anime4kActive ? 'block' : 'hidden'
                }`}
              />

              {/* Anime4K WebGL2 output canvas (bakes color/gamma in present pass; strictly BELOW subtitles!) */}
              <canvas
                ref={anime4kCanvasRef}
                data-testid="anime4k-canvas"
                className={`${videoFitClass} ${anime4kActive ? 'block' : 'hidden'}`}
              />

              {/* JASSUB (libass WebAssembly) subtitle canvas layer — strictly unaffected by video color/gamma */}
              <div
                ref={subtitleLayerRef}
                data-testid="subtitle-libass-layer"
                className={`absolute inset-0 z-10 pointer-events-none flex items-center justify-center ${
                  session?.subtitleRenderMode === 'libass-wasm' ? 'opacity-100' : 'opacity-0'
                }`}
              />
            </div>

            {/* Interactive Split-Screen Before/After Visual Compare Curtain */}
            {!isMiniPlayer && !isLocked && session && (
              <SplitCompareOverlay
                active={splitCompareActive && !compareBypass}
                splitPct={splitComparePct}
                swapped={splitCompareSwapped}
                enhancementSummary={formatSplitEnhancementSummary(
                  prefs.video.anime4kMode,
                  prefs.video.anime4kQuality,
                  prefs.video.color,
                  prefs.video.customPresets
                )}
                hasEnhancement={hasActiveVisualEnhancement(
                  prefs.video.anime4kMode,
                  prefs.video.color
                )}
                controlsVisible={effectiveControlsVisible}
                isPlaying={session.status === 'playing'}
                currentTime={session.currentTime}
                videoFitClass={videoFitClass}
                stageTransformStyle={stageTransformStyle}
                getRawVideoSource={() => controllerRef.current?.getRawVideoSource() ?? null}
                onSplitPctChange={setSplitComparePct}
                onToggleSwap={() => {
                  setSplitCompareSwapped((s) => !s);
                  bumpActivity();
                }}
                onClose={() => {
                  setSplitCompareActive(false);
                  bumpActivity();
                  announce('Split-screen comparison closed');
                }}
                onActivity={bumpActivity}
              />
            )}

            {/* Subtle depth veil when a menu or settings modal is open */}
            <motion.div
              aria-hidden="true"
              data-testid="player-stage-depth-veil"
              initial={false}
              animate={{ opacity: playerStageLayout.dimOpacity }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.22, ease: LAYOUT_SETTLE_EASE }}
              className="pointer-events-none absolute inset-0 z-15 bg-[#030712]"
            />
          </motion.div>

          {/* In-Page Mini-Player Controls Overlay (reuses single active session) */}
          <AnimatePresence>
            {isMiniPlayer && session && (() => {
              const miniControlsVisible = shouldShowMiniPlayerControls({
                isPlaying: session.status === 'playing',
                isHovered: miniPlayerHovered,
                isFocused: miniPlayerFocused,
              });
              const miniProgressPct = computeMiniPlayerProgressPct(
                session.currentTime,
                session.duration
              );
              return (
                <motion.div
                  key="mini-player-controls-layer"
                  data-testid="mini-player-controls"
                  data-controls-visible={miniControlsVisible ? 'true' : 'false'}
                  initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.99 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
                      : {
                          y: POPOVER_SURFACE_SPRING,
                          scale: POPOVER_SURFACE_SPRING,
                          opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
                        }
                  }
                  onPointerDownCapture={(e) => {
                    const targetEl = e.target as HTMLElement | null;
                    if (targetEl?.closest('button, [role="slider"]')) {
                      e.stopPropagation();
                    }
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setMiniPlayerHovered(true);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setMiniPlayerHovered(false);
                  }}
                  onClick={(e) => {
                    if (suppressMiniClickRef.current) return;
                    const targetEl = e.target as HTMLElement | null;
                    if (targetEl?.closest('button, [role="slider"]')) return;
                    setMiniPlayerHovered((v) => !v);
                  }}
                  onFocusCapture={() => setMiniPlayerFocused(true)}
                  onBlurCapture={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setMiniPlayerFocused(false);
                    }
                  }}
                  className="group/mini absolute inset-0 z-30 flex flex-col justify-between"
                >
                {/* Hover/Focus/Paused Interactive Frosted Controls Layer */}
                <div
                  className={`flex flex-col justify-between flex-1 bg-gradient-to-t from-[#030712]/92 via-[#030712]/20 to-[#030712]/80 p-2.5 pb-3 transition-opacity duration-200 ${
                    miniControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#F8FAFC] truncate">
                      {session.fileName}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid="mini-player-expand-btn"
                        onClick={() => {
                          setMiniPlayerHovered(false);
                          setMiniPlayerFocused(false);
                          setIsMiniPlayer(false);
                          bumpActivity();
                        }}
                        aria-label="Expand mini-player"
                        className="min-h-[30px] min-w-[30px] rounded-lg bg-[#0F172A]/90 hover:bg-[#1E293B] text-[#BAE6FD] flex items-center justify-center border border-[rgba(186,230,253,0.16)] transition-colors"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="mini-player-close-btn"
                        onClick={() => {
                          setMiniPlayerHovered(false);
                          setMiniPlayerFocused(false);
                          setIsMiniPlayer(false);
                          setSplitCompareActive(false);
                          controllerRef.current?.closeSession().catch(() => {});
                        }}
                        aria-label="Close mini-player and stop playback"
                        className="min-h-[30px] min-w-[30px] rounded-lg bg-[#0F172A]/90 hover:bg-rose-500/25 text-[#E2E8F0] hover:text-rose-200 flex items-center justify-center border border-[rgba(186,230,253,0.16)] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="mini-player-playpause-btn"
                        onClick={() => controllerRef.current?.togglePlay().catch(() => {})}
                        aria-label={session.status === 'playing' ? 'Pause' : 'Play'}
                        className="min-h-[32px] px-2.5 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] text-xs font-semibold inline-flex items-center gap-1 shadow-sm"
                      >
                        {session.status === 'playing' ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-testid="mini-player-skip-back-btn"
                        onClick={() => {
                          const cur = controllerRef.current?.getSnapshot().currentTime ?? session.currentTime;
                          controllerRef.current?.seek(Math.max(0, cur - 10)).catch(() => {});
                        }}
                        aria-label="Seek back 10 seconds"
                        title="Back 10s"
                        className="min-h-[32px] min-w-[30px] rounded-lg bg-[#0F172A]/85 hover:bg-[#1E293B] text-[#E2E8F0] hover:text-[#BAE6FD] flex items-center justify-center border border-[rgba(186,230,253,0.12)] transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="mini-player-skip-fwd-btn"
                        onClick={() => {
                          const snap = controllerRef.current?.getSnapshot();
                          const cur = snap?.currentTime ?? session.currentTime;
                          const dur = snap?.duration ?? session.duration;
                          const target = dur > 0 ? Math.min(dur, cur + 10) : cur + 10;
                          controllerRef.current?.seek(target).catch(() => {});
                        }}
                        aria-label="Seek forward 10 seconds"
                        title="Forward 10s"
                        className="min-h-[32px] min-w-[30px] rounded-lg bg-[#0F172A]/85 hover:bg-[#1E293B] text-[#E2E8F0] hover:text-[#BAE6FD] flex items-center justify-center border border-[rgba(186,230,253,0.12)] transition-colors"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid="mini-player-mute-btn"
                        onClick={handleToggleMute}
                        aria-label={prefs.audio.muted || prefs.audio.volume === 0 ? 'Unmute' : 'Mute'}
                        aria-pressed={prefs.audio.muted}
                        className="min-h-[32px] min-w-[30px] rounded-lg bg-[#0F172A]/85 hover:bg-[#1E293B] text-[#E2E8F0] hover:text-[#BAE6FD] flex items-center justify-center border border-[rgba(186,230,253,0.12)] transition-colors"
                      >
                        {prefs.audio.muted || prefs.audio.volume === 0 ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-[#BAE6FD] whitespace-nowrap">
                      {formatTime(session.currentTime)} / {formatTime(session.duration)}
                    </span>
                  </div>
                </div>

                {/* Always-visible hairline live progress bar; expands cleanly for click or keyboard slider seeking */}
                <div
                  role="slider"
                  tabIndex={session.duration > 0 ? 0 : -1}
                  data-testid="mini-player-seekbar"
                  aria-label="Seek in mini-player"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(Math.max(0, session.duration))}
                  aria-valuenow={Math.round(Math.max(0, session.currentTime))}
                  aria-valuetext={`${formatTime(session.currentTime)} of ${formatTime(session.duration)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const targetSec = computeMiniPlayerSeekTime(
                      e.clientX,
                      rect.left,
                      rect.width,
                      session.duration
                    );
                    controllerRef.current?.seek(targetSec).catch(() => {});
                  }}
                  onKeyDown={(e) => {
                    const snap = controllerRef.current?.getSnapshot();
                    const targetSec = computeMiniPlayerKeyboardSeekTime({
                      currentTime: snap?.currentTime ?? session.currentTime,
                      duration: snap?.duration ?? session.duration,
                      key: e.key,
                      shiftKey: e.shiftKey,
                    });
                    if (targetSec === null) return;
                    e.preventDefault();
                    e.stopPropagation();
                    controllerRef.current?.seek(targetSec).catch(() => {});
                  }}
                  className={`relative w-full bg-[#BAE6FD]/18 hover:bg-[#BAE6FD]/26 transition-[height,background-color] duration-150 cursor-pointer block focus-visible:!outline-none focus-visible:h-2.5 focus-visible:bg-[#BAE6FD]/28 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#BAE6FD] ${
                    miniControlsVisible ? 'h-2' : 'h-[3px]'
                  }`}
                >
                  <span
                    data-testid="mini-player-progress"
                    style={{ width: `${miniProgressPct.toFixed(2)}%` }}
                    className="block h-full bg-[#38BDF8] transition-[width] duration-100"
                  />
                </div>
                </motion.div>
              );
            })()}
          </AnimatePresence>

          {/* Basic readable text subtitle fallback with subtle CSS fade-in/out (unaffected by video color/gamma) */}
          <BasicSubtitleOverlay
            enabled={basicTextSubtitlesEnabled}
            contextKey={basicSubtitleContextKey}
            activeCues={session?.activeCues ?? []}
            appearance={prefs.subtitles.appearance}
            controlsVisible={effectiveControlsVisible}
          />

          {/* Accurate Magnifier Lens (strictly z-15: above video & subtitles, below z-20/z-25 player chrome) */}
          {!isIdle && !isMiniPlayer && !isLocked && !activeMenu && session && (
            <MagnifierLens
              showWidget={prefs.video.showMagnifierWidget}
              enabled={lensActive}
              onToggle={() => toggleLens()}
              strength={prefs.video.magnifierStrength}
              diameter={prefs.video.magnifierDiameter}
              showBorder={prefs.video.magnifierShowBorder}
              touchMode={prefs.video.magnifierTouchMode}
              pointerPos={magnifierPos}
              stageEl={videoStageEl}
              fitMode={prefs.video.fitMode}
              zoomAmount={appliedZoomScale}
              rotationDeg={prefs.video.rotationDeg}
              videoFilterCss={videoColorFilter}
              sourceIncludesColor={anime4kActive}
              getSource={() => controllerRef.current?.getActiveVideoSource() ?? null}
              onTouchPointerChange={setMagnifierPos}
            />
          )}

          {/* Subtle Web Audio Frequency Bar Chart Visualizer (bottom-right when music/high-energy detected) */}
          <AudioVisualizer
            enabled={prefs.audio.showAudioVisualizer}
            isPlaying={session?.status === 'playing'}
            controlsVisible={effectiveControlsVisible}
            miniPlayer={isMiniPlayer}
            hasSkipButton={Boolean(
              !activeMenu &&
                (activeSkipCue ||
                  (!isMiniPlayer &&
                    !isLocked &&
                    prefs.video.autoSkipIntroDetection &&
                    autoSkipSuggestion))
            )}
            getAnalyserNode={getVisualizerAnalyser}
          />

          {/* Opt-in Manual Skip Intro / Skip Outro Button (chapter cues take priority; automated +90s transition cue otherwise) */}
          {activeSkipCue ? (
            !activeMenu && (
              <div
                data-no-gesture="true"
                className={`absolute right-5 z-[28] pr-safe transition-[bottom] duration-200 ${
                  effectiveControlsVisible ? 'bottom-32 sm:bottom-[108px]' : 'bottom-7'
                }`}
              >
                <button
                  type="button"
                  data-testid="skip-cue-button"
                  onClick={() => {
                    controllerRef.current?.seek(activeSkipCue.end).catch(() => {});
                    flashHud('fwd', activeSkipCue.label);
                    announce(`${activeSkipCue.label} to ${formatTime(activeSkipCue.end)}`);
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#0F172A]/92 hover:bg-[#1E293B] border border-[#38BDF8]/55 text-[#F8FAFC] text-xs font-semibold inline-flex items-center gap-2 shadow-xl backdrop-blur-md transition-all active:scale-[0.98]"
                >
                  <FastForward className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>{activeSkipCue.label}</span>
                </button>
              </div>
            )
          ) : (
            !isMiniPlayer &&
            !isLocked &&
            !activeMenu &&
            prefs.video.autoSkipIntroDetection &&
            autoSkipSuggestion && (
              <div
                data-no-gesture="true"
                className={`absolute right-5 z-[28] pr-safe transition-[bottom] duration-200 flex items-center gap-1.5 ${
                  effectiveControlsVisible ? 'bottom-32 sm:bottom-[108px]' : 'bottom-7'
                }`}
              >
                <button
                  type="button"
                  data-testid="auto-skip-intro-button"
                  data-skip-reason={autoSkipSuggestion.reason}
                  onClick={() => {
                    const target = autoSkipSuggestion.targetSec;
                    const delta = autoSkipSuggestion.skipDeltaSec;
                    introDetectorRef.current = {
                      ...introDetectorRef.current,
                      activeSuggestion: null,
                    };
                    setAutoSkipSuggestion(null);
                    controllerRef.current?.seek(target).catch(() => {});
                    flashHud('fwd', `Skip Intro +${delta}s`);
                    announce(`Skipped intro ahead ${delta} seconds to ${formatTime(target)}`);
                  }}
                  className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#0F172A]/94 hover:bg-[#1E293B] border border-[#38BDF8]/55 text-left inline-flex items-center gap-2.5 shadow-xl backdrop-blur-md transition-all active:scale-[0.98]"
                >
                  <FastForward className="w-4 h-4 text-[#38BDF8] shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                      <span>Skip Intro</span>
                      <span className="font-mono text-[11px] text-[#38BDF8]">
                        +{autoSkipSuggestion.skipDeltaSec}s
                      </span>
                    </div>
                    <div className="text-[10px] text-[#94A3B8]">
                      {autoSkipSuggestion.reasonLabel}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  data-testid="dismiss-auto-skip-btn"
                  aria-label="Dismiss Skip Intro suggestion"
                  onClick={() => {
                    introDetectorRef.current = dismissIntroSuggestion(introDetectorRef.current);
                    setAutoSkipSuggestion(null);
                  }}
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[rgba(186,230,253,0.16)] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center shadow-lg backdrop-blur-md transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )
          )}

          {/* Top Bar Scrim Overlay (Minimize to Home Mini-Player, filename, FPS overlay) */}
          {!isMiniPlayer && (
            <motion.div
              data-testid="top-chrome-bar"
              data-visible={effectiveControlsVisible ? 'true' : 'false'}
              data-no-gesture="true"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
              animate={topChromeMotion.animate}
              transition={topChromeMotion.transition}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') {
                  setIsControlsHovered(true);
                }
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === 'mouse') {
                  setIsControlsHovered(false);
                  bumpActivity();
                }
              }}
              className="pointer-events-none absolute top-0 inset-x-0 z-20 will-change-transform"
            >
              <div
                className={`flex items-center justify-between gap-3 bg-gradient-to-b from-[#030712]/88 via-[#030712]/48 to-transparent px-3 sm:px-5 pt-3 pt-safe pb-8 pl-safe pr-safe ${
                  effectiveControlsVisible ? 'pointer-events-auto' : 'pointer-events-none'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    data-testid="mini-player-enter-btn"
                    onClick={() => {
                      setActiveMenu(null);
                      setMagnifierPos(null);
                      setIsMiniPlayer(true);
                      announce('Returned to Home with Mini-Player active');
                    }}
                    aria-label="Return to Home in Mini-Player"
                    title="Return to Home (Mini-Player)"
                    className="min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] flex items-center justify-center rounded-lg text-[#E2E8F0] hover:text-[#BAE6FD] hover:bg-[#38BDF8]/12 transition-colors shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h1
                        data-testid="player-header-title"
                        title={session?.fileName}
                        className="text-sm font-medium text-[#F8FAFC] truncate min-w-0"
                      >
                        {currentTrackingRecord
                          ? `${currentTrackingRecord.match.title}${
                              currentTrackingRecord.match.episode != null
                                ? ` · Ep ${currentTrackingRecord.match.episode}`
                                : ''
                            }`
                          : session?.fileName}
                      </h1>
                      <AnimeSyncStatusBadge
                        state={animeSyncBadgeState}
                        onClick={() => {
                          setActiveMenu('anime');
                          bumpActivity();
                        }}
                      />
                    </div>
                    <div className="text-[11px] text-[#94A3B8] flex items-center gap-1.5 truncate">
                      <span>{session?.diagnostics.container}</span>
                      {session && session.videoWidth > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {session.videoWidth}×{session.videoHeight}
                          </span>
                        </>
                      )}
                      {anime4kActive && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#38BDF8] font-mono">
                            {session?.anime4kMode === 'lite' ? 'Lite' : `Anime4K ${session?.anime4kMode}`}
                          </span>
                        </>
                      )}
                      {session?.subtitleRenderMode === 'libass-wasm' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#BAE6FD]">libass</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-2 shrink-0">
                  <HeavenlyLogo compact />
                </div>
              </div>
            </motion.div>
          )}

          {/* Battery Status Overlay (top-right strictly in full-screen / full-window mode via App Battery Status API) */}
          <BatteryOverlay
            visible={batteryBadgeVisible}
            controlsVisible={effectiveControlsVisible}
            levelPct={batteryStatus?.levelPct ?? null}
            charging={batteryStatus?.charging ?? false}
          />

          {/* FPS Overlay (independent visibility with 3s auto-dim, offset cleanly below Battery overlay only when actually visible) */}
          {!isMiniPlayer && session && prefs.video.fpsOverlay && (
            <div
              className={`absolute right-4 z-25 pr-safe transition-[top] duration-200 ${
                batteryBadgeVisible
                  ? effectiveControlsVisible
                    ? 'top-24'
                    : 'top-14'
                  : 'top-16'
              }`}
            >
              <FpsOverlay
                visible={prefs.video.fpsOverlay}
                status={session.status}
                diagnostics={session.diagnostics}
                interactionStamp={interactionStamp}
              />
            </div>
          )}

          {recoveryHint && refreshBackup && refreshBackup.fileId === session?.fileId && !activeMenu && !isMiniPlayer && (
            <div data-no-gesture="true" className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-slate-950/95 border border-sky-400/30 px-3 rounded-xl shadow-lg whitespace-nowrap text-xs">
              <span className="text-slate-300">Still black?</span>
              <button type="button" className="min-h-11 text-sky-300 font-semibold" onClick={reloadPicture}>
                Reload &amp; reimport
              </button>
              <button type="button" aria-label="Dismiss recovery" className="min-w-9 min-h-11 text-lg" onClick={() => setRecoveryHint(false)}>×</button>
            </div>
          )}

          {/* PiP / Folder subtle status notice */}
          {!isMiniPlayer && pipNote && (
            <div
              role="status"
              data-testid="pip-status-note"
              className="absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-md rounded-xl bg-[#0F172A]/94 border border-[#38BDF8]/35 px-3.5 py-2 text-xs text-[#BAE6FD] shadow-xl text-center"
            >
              {pipNote}
            </div>
          )}

          {/* Right-side Accessible Two-Tap Screen Lock Overlay (hides cleanly when a menu/dropdown is open) */}
          {!isMiniPlayer && !isIdle && (
            <ScreenLockOverlay
              lockState={lockState}
              controlsVisible={effectiveControlsVisible && !activeMenu}
              onActivateLock={handleActivateLock}
              onLockedStageTap={() => {
                // Tapping locked stage subtly pulses lock button without unlocking
                announce('Controls locked. Tap the lock button twice to unlock.');
              }}
            />
          )}

          {/* Non-blocking Recovery & Anime Suggestion Banners */}
          {!isMiniPlayer && !isLocked && (
            <NonBlockingBanners
              recoveryPrompt={session?.recoveryPrompt ?? null}
              animeSuggestionText={animeSuggestionText}
              onTapToPlay={() => controllerRef.current?.play().catch(() => {})}
              onReselectFile={triggerFilePicker}
              onOpenAnimeSuggestion={() => setActiveMenu('anime')}
              onDismissAnimeSuggestion={() => setAnimeSuggestionDismissed(true)}
            />
          )}

          {/* Opening / Buffering calm status overlay with readyState progress bar */}
          {(session?.status === 'opening' || session?.status === 'buffering') && (
            <BufferingOverlay
              status={session.status}
              fileName={session.fileName}
              readyState={session.mediaReadyState}
              networkState={session.mediaNetworkState}
              bufferedRanges={session.bufferedRanges}
              currentTime={session.currentTime}
              duration={session.duration}
              sourceKind={session.sourceKind}
              compact={isMiniPlayer}
              onCancelOpening={() => controllerRef.current?.cancelOpening()}
            />
          )}

          {/* Error State */}
          {!isMiniPlayer && session?.status === 'error' && (
            <div
              role="alert"
              data-testid="playback-error-panel"
              className="absolute inset-0 z-30 flex items-center justify-center bg-[#030712]/92 px-6"
            >
              <div className="w-full max-w-md rounded-2xl bg-[#0F172A] border border-rose-400/25 p-6 text-center space-y-4 shadow-2xl">
                <AlertCircle className="w-8 h-8 text-rose-300 mx-auto" />
                <div className="space-y-1.5">
                  <h2 className="font-display text-base font-semibold text-[#F8FAFC]">
                    Unable to play this file
                  </h2>
                  <p className="text-xs text-[#CBD5E1] leading-relaxed">
                    {session.errorMessage || 'The video or audio stream could not be decoded.'}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
                  {refreshBackup && refreshBackup.fileId === session.fileId && (
                    <button type="button" className="min-h-11 px-3 rounded-xl bg-sky-400/15 text-sky-200 text-sm" onClick={reloadPicture}>
                      Reload &amp; reimport
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={triggerFilePicker}
                    className="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] font-semibold text-sm inline-flex items-center justify-center gap-2"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Open another file
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab('diagnostics');
                      setActiveMenu('settings');
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-sm text-[#E2E8F0]"
                  >
                    View diagnostics
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Compact Live Touch Gesture HUD (brightness / volume / seek preview / hold speed) */}
          {!isMiniPlayer && activeGestureHud && (
            <div
              data-testid="gesture-hud"
              data-gesture-kind={activeGestureHud.kind}
              aria-live="off"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 rounded-xl bg-[#0F172A]/92 backdrop-blur-md border border-[#38BDF8]/40 px-4 py-2.5 text-center shadow-2xl"
            >
              <div className="flex items-center justify-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                {activeGestureHud.kind === 'brightness' && (
                  <Sun className="w-4 h-4 text-[#38BDF8]" />
                )}
                {activeGestureHud.kind === 'volume' && (
                  <Volume2 className="w-4 h-4 text-[#38BDF8]" />
                )}
                {activeGestureHud.kind === 'hold-speed' && (
                  <FastForward className="w-4 h-4 text-[#38BDF8]" />
                )}
                <span className="font-mono tabular-nums text-[#BAE6FD]">
                  {activeGestureHud.label}
                </span>
              </div>
              {activeGestureHud.detail && (
                <div className="text-[11px] font-mono tabular-nums text-[#94A3B8] mt-0.5">
                  {activeGestureHud.detail}
                </div>
              )}
            </div>
          )}

          {/* On-Screen Keyboard Shortcut Feedback Overlay */}
          <ShortcutFeedbackOverlay
            toast={shortcutToast}
            enabled={prefs.video.showShortcutOverlay}
            controlsVisible={effectiveControlsVisible}
            miniPlayer={isMiniPlayer}
          />

          {/* Brief Play / Pause / Skip / Zoom / Bookmark HUD Feedback */}
          <AnimatePresence>
            {!isMiniPlayer && !activeGestureHud && hudBadge && (() => {
              const isBookmarkSuccess =
                hudBadge.icon === 'bookmark' &&
                (hudBadge.text.startsWith('Bookmarked ') ||
                  hudBadge.text.startsWith('Updated '));
              const bookmarkMotion = getBookmarkSaveBadgeMotionSpec(prefersReducedMotion);

              return (
                <motion.div
                  key={hudBadge.id}
                  data-testid="hud-feedback-badge"
                  data-hud-icon={hudBadge.icon}
                  data-bookmark-success={isBookmarkSuccess ? 'true' : 'false'}
                  data-badge-motion={prefersReducedMotion ? 'reduced' : 'spring'}
                  initial={
                    isBookmarkSuccess
                      ? bookmarkMotion.initial
                      : { opacity: 0, scale: 0.9, y: 6 }
                  }
                  animate={
                    isBookmarkSuccess
                      ? bookmarkMotion.animate
                      : { opacity: 1, scale: 1, y: 0 }
                  }
                  exit={
                    isBookmarkSuccess
                      ? bookmarkMotion.exit
                      : { opacity: 0, scale: 1.03, y: -2 }
                  }
                  transition={
                    isBookmarkSuccess
                      ? bookmarkMotion.transition
                      : prefersReducedMotion
                        ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
                        : {
                            scale: HUD_BADGE_SPRING,
                            y: HUD_BADGE_SPRING,
                            opacity: { duration: 0.14, ease: LAYOUT_SETTLE_EASE },
                          }
                  }
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 rounded-xl bg-[#0F172A]/92 backdrop-blur-md border px-4 py-2.5 flex items-center gap-2 text-sm font-medium text-[#F8FAFC] will-change-transform ${
                    isBookmarkSuccess
                      ? 'border-sky-300/55 shadow-[0_14px_34px_rgba(3,7,18,0.72),0_0_22px_rgba(56,189,248,0.22)]'
                      : 'border-[rgba(186,230,253,0.18)] shadow-xl'
                  }`}
                >
                  {hudBadge.icon === 'play' && (
                    <Play className="w-4 h-4 text-[#38BDF8] fill-current" />
                  )}
                  {hudBadge.icon === 'pause' && (
                    <Pause className="w-4 h-4 text-[#38BDF8] fill-current" />
                  )}
                  {hudBadge.icon === 'back' && <RotateCcw className="w-4 h-4 text-[#38BDF8]" />}
                  {hudBadge.icon === 'fwd' && <RotateCw className="w-4 h-4 text-[#38BDF8]" />}
                  {hudBadge.icon === 'mute' && <VolumeX className="w-4 h-4 text-[#38BDF8]" />}
                  {hudBadge.icon === 'vol' && <Volume2 className="w-4 h-4 text-[#38BDF8]" />}
                  {hudBadge.icon === 'zoom' && <Maximize2 className="w-4 h-4 text-[#38BDF8]" />}
                  {hudBadge.icon === 'bookmark' && (
                    <motion.span
                      initial={
                        isBookmarkSuccess
                          ? { scale: bookmarkMotion.iconInitialScale }
                          : false
                      }
                      animate={{ scale: bookmarkMotion.iconAnimateScale }}
                      transition={bookmarkMotion.transition.scale}
                      className="relative inline-flex items-center justify-center will-change-transform"
                    >
                      <Bookmark className="w-4 h-4 text-[#38BDF8] fill-current" />
                      {isBookmarkSuccess && (
                        <span className="absolute -right-1.5 -bottom-1 w-3 h-3 rounded-full bg-emerald-400 text-[#030712] flex items-center justify-center ring-1 ring-[#0F172A]">
                          <Check className="w-2 h-2 stroke-[3]" />
                        </span>
                      )}
                    </motion.span>
                  )}
                  {hudBadge.icon === 'playlist' && (
                    <ListVideo className="w-4 h-4 text-[#38BDF8]" />
                  )}
                  {hudBadge.icon === 'repeat' && (
                    <Repeat className="w-4 h-4 text-[#38BDF8]" />
                  )}
                  {hudBadge.icon === 'camera' && (
                    <Camera className="w-4 h-4 text-[#38BDF8]" />
                  )}
                  {hudBadge.icon === 'stepBack' && (
                    <StepBack className="w-4 h-4 text-[#38BDF8]" />
                  )}
                  {hudBadge.icon === 'stepForward' && (
                    <StepForward className="w-4 h-4 text-[#38BDF8]" />
                  )}
                  {hudBadge.icon === 'subtitles' && (
                    <Captions className="w-4 h-4 text-[#38BDF8]" />
                  )}
                  <span className="font-mono tabular-nums text-[#BAE6FD]">{hudBadge.text}</span>
                </motion.div>
              );
            })()}
          </AnimatePresence>

          {/* Subtle optical shutter pulse when capturing a high-res PNG frame */}
          <AnimatePresence>
            {shutterFlashId > 0 && !isMiniPlayer && (
              <motion.div
                key={shutterFlashId}
                aria-hidden="true"
                data-testid="frame-shutter-flash"
                initial={{ opacity: 0.34 }}
                animate={{ opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="pointer-events-none absolute inset-0 z-30 bg-[#BAE6FD]"
              />
            )}
          </AnimatePresence>

          {/* Up Next Episode Auto-Advance Countdown Overlay */}
          {!isMiniPlayer && !isLocked && (
            <UpNextOverlay
              item={upNextState?.item ?? null}
              resumeRecord={
                upNextState?.item.fileId ? fileStore.resume[upNextState.item.fileId] : undefined
              }
              trackingRecord={
                upNextState?.item.fileId ? fileStore.tracking[upNextState.item.fileId] : null
              }
              folderLabel={activeFolderLabel}
              secondsRemaining={upNextState?.secondsRemaining ?? 0}
              totalSeconds={upNextState?.totalSeconds ?? 5}
              controlsVisible={effectiveControlsVisible}
              suppressed={Boolean(activeMenu && activeMenu !== 'gototime')}
              onPlayNow={() => {
                if (!upNextState) return;
                const idx = upNextState.nextIndex;
                setUpNextState(null);
                handleSelectEpisode(idx);
              }}
              onCancel={() => {
                setUpNextState(null);
                announce('Cancelled auto-play next episode');
              }}
            />
          )}

          {/* Drag-over highlight during active playback */}
          <AnimatePresence>
            {!isMiniPlayer && isDragOver && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="pointer-events-none absolute inset-4 z-40 rounded-2xl border-2 border-dashed border-[#38BDF8] bg-[#030712]/82 backdrop-blur-xs flex items-center justify-center"
              >
                <div className="text-center space-y-1.5 px-4">
                  {dragFileCount > 1 ? (
                    <ListVideo className="w-7 h-7 text-[#38BDF8] mx-auto" />
                  ) : (
                    <FolderOpen className="w-7 h-7 text-[#38BDF8] mx-auto" />
                  )}
                  <p className="font-display text-base font-medium text-[#F8FAFC]">
                    {dragFileCount > 1
                      ? `Drop ${dragFileCount} files to build a playlist or attach subtitles`
                      : 'Drop a video, playlist, or subtitle file (.ass, .srt, .vtt)'}
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom Transport Overlay */}
          {!isMiniPlayer && (
            <div className="pointer-events-none absolute bottom-0 inset-x-0 z-35">
              <TransportBar
                visible={effectiveControlsVisible}
                suppressed={
                  viewportWidth < 768 &&
                  activeMenu !== null &&
                  activeMenu !== 'chapters' &&
                  activeMenu !== 'gototime'
                }
                status={session?.status ?? 'idle'}
                currentTime={session?.currentTime ?? 0}
                duration={session?.duration ?? 0}
                bufferedRanges={session?.bufferedRanges ?? []}
                bookmarks={currentFileBookmarks}
                recentlySavedBookmarkId={recentlySavedBookmark?.id ?? null}
                bookmarkSavePulseKey={recentlySavedBookmark?.pulseKey ?? 0}
                chapters={normalizedChapters}
                abLoop={abLoop}
                repeatVideo={repeatVideo}
                sleepTimerLabel={sleepTimerLabel}
                autoSkipSuggestion={
                  prefs.video.autoSkipIntroDetection ? autoSkipSuggestion : null
                }
                thumbnailSampler={thumbnailSampler}
                videoWidth={session?.videoWidth ?? 0}
                videoHeight={session?.videoHeight ?? 0}
                volume={prefs.audio.volume}
                muted={prefs.audio.muted}
                volumeBoostPct={prefs.audio.volumeBoostPct}
                loudnessMode={prefs.audio.loudnessMode}
                playbackRate={session?.actualPlaybackRate ?? prefs.video.playbackRate}
                temporaryPlaybackRate={session?.temporaryPlaybackRate ?? null}
                activeMenu={activeMenu}
                subtitlesEnabled={Boolean(session?.activeSubtitleTrackId)}
                isFullscreen={isFullscreen}
                isFullWindow={isFullWindow}
                isNativePiP={Boolean(session?.isNativePiP)}
                hasEpisodeQueue={episodeQueue.length > 0}
                episodeCount={episodeQueue.length}
                isTemporaryPlaylist={isTemporaryPlaylist}
                hasPrevEpisode={currentEpisodeIndex > 0}
                hasNextEpisode={
                  currentEpisodeIndex >= 0 && currentEpisodeIndex < episodeQueue.length - 1
                }
                animeTrackerVisible={anyTrackerEnabled}
                animeMatchSummary={
                  currentTrackingRecord
                    ? `${currentTrackingRecord.match.title}${
                        currentTrackingRecord.match.episode != null
                          ? ` · ${currentTrackingRecord.match.episode}`
                          : ''
                      }`
                    : null
                }
                showTouchPanic={
                  prefs.schoolMode.enabled && prefs.schoolMode.showTouchPanicButton
                }
                goToTimeShortcutLabel={formatBindingLabel(prefs.shortcuts.goToTime)}
                onTogglePlay={() => {
                  controllerRef.current?.togglePlay().catch(() => {});
                  bumpActivity();
                }}
                onSeek={(sec) => {
                  controllerRef.current?.seek(sec).catch(() => {});
                  bumpActivity();
                }}
                onJumpToChapter={(chapter: NormalizedChapter) => {
                  controllerRef.current?.seek(chapter.start).catch(() => {});
                  flashHud('fwd', chapter.title);
                  announce(`Jumped to chapter ${chapter.index + 1}: ${chapter.title}`);
                  bumpActivity();
                }}
                onSkipCueJump={(targetSec: number, label: string) => {
                  controllerRef.current?.seek(targetSec).catch(() => {});
                  if (autoSkipSuggestion) {
                    introDetectorRef.current = dismissIntroSuggestion(introDetectorRef.current);
                    setAutoSkipSuggestion(null);
                  }
                  flashHud('fwd', label);
                  announce(`${label} to ${formatTime(targetSec)}`);
                  bumpActivity();
                }}
                onSkip={(delta) => {
                  const cur = controllerRef.current?.getSnapshot().currentTime ?? 0;
                  controllerRef.current?.seek(Math.max(0, cur + delta)).catch(() => {});
                  flashHud(
                    delta < 0 ? 'back' : 'fwd',
                    delta < 0 ? `${delta}s` : `+${delta}s`
                  );
                  bumpActivity();
                }}
                onPrevEpisode={() => {
                  if (currentEpisodeIndex > 0) {
                    handleSelectEpisode(currentEpisodeIndex - 1);
                  }
                }}
                onNextEpisode={() => {
                  if (currentEpisodeIndex >= 0 && currentEpisodeIndex < episodeQueue.length - 1) {
                    handleSelectEpisode(currentEpisodeIndex + 1);
                  }
                }}
                onVolumeChange={handleVolumeChange}
                onToggleMute={handleToggleMute}
                onToggleMenu={(m) => {
                  setSubtitleAutoOpened(false);
                  setVideoMenuOpenSleep(false);
                  if (m === 'subtitles') setSubtitleMenuView('tracks');
                  setActiveMenu(m);
                  bumpActivity();
                }}
                onOpenSleepSettings={handleOpenSleepQuickSettings}
                onTogglePiPOrMini={handleTogglePiPOrMini}
                onToggleFullscreen={handleToggleFullscreen}
                onOpenFile={triggerFilePicker}
                onPanic={handlePanicRedirect}
                onScrubStateChange={setIsScrubbing}
                onHoverChange={(hovered) => {
                  setIsControlsHovered(hovered);
                  if (!hovered) {
                    bumpActivity();
                  }
                }}
                onFocusWithinChange={(focused) => {
                  setIsControlsFocused(focused);
                  bumpActivity();
                }}
              />
            </div>
          )}
        </motion.div>
      </div>

      {/* Episodes Queue Drawer */}
      <OverlayShell
        open={activeMenu === 'episodes'}
        title={isTemporaryPlaylist ? 'Temporary Playlist' : 'Episodes'}
        subtitle={
          isTemporaryPlaylist
            ? `${episodeQueue.length} queued · session only`
            : activeFolderLabel || undefined
        }
        onClose={handleCloseActiveMenu}
        variant="drawer"
        widthClass={
          prefs.video.episodesViewMode === 'grid' ? 'md:w-[580px] lg:w-[620px]' : 'md:w-[460px]'
        }
      >
        <EpisodesMenu
          folderLabel={activeFolderLabel}
          isTemporaryPlaylist={isTemporaryPlaylist}
          episodes={episodeQueue}
          currentIndex={currentEpisodeIndex}
          resumeMap={fileStore.resume}
          trackingByFile={fileStore.tracking}
          viewMode={prefs.video.episodesViewMode}
          onViewModeChange={handleEpisodesViewModeChange}
          onSelectEpisode={(idx) => {
            setActiveMenu(null);
            handleSelectEpisode(idx);
          }}
          onToggleEpisodeWatched={handleToggleEpisodeWatched}
          onOpenAnotherFolder={() => {
            setActiveMenu(null);
            handleOpenFolderClick();
          }}
          onAddMoreFiles={() => {
            appendTempPlaylistRef.current = true;
            multiFileInputRef.current?.click();
          }}
          onRemoveEpisode={handleRemoveFromTempPlaylist}
          onClearQueue={handleClearTempPlaylist}
        />
      </OverlayShell>

      {/* Audio Menu */}
      <OverlayShell
        open={activeMenu === 'audio'}
        title="Audio"
        subtitle={session?.fileName || undefined}
        onClose={handleCloseActiveMenu}
        widthClass="md:w-[390px]"
      >
        <AudioMenu
          engine={session?.engine ?? 'movi'}
          tracks={session?.audioTracks ?? []}
          preferredLanguage={prefs.audio.preferredLanguage}
          volume={prefs.audio.volume}
          muted={prefs.audio.muted}
          volumeBoostPct={prefs.audio.volumeBoostPct}
          loudnessMode={prefs.audio.loudnessMode}
          audioDelayMs={session?.audioDelayMs ?? 0}
          eq={prefs.audio.eq}
          audioGraphStatus={session?.diagnostics.audioGraphStatus ?? 'direct'}
          onSelectTrack={handleSelectAudioTrack}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
          onVolumeBoostChange={handleVolumeBoostChange}
          onLoudnessModeChange={handleLoudnessModeChange}
          speechBoost={prefs.audio.speechBoost}
          onSpeechBoostChange={(speechBoost) =>
            setPrefs(p => ({ ...p, audio: { ...p.audio, speechBoost } }))
          }
          onAudioDelayChange={(ms) => controllerRef.current?.setAudioDelayMs(ms)}
          onEqChange={handleEqChange}
          onSwitchToMoviEngine={() => {
            controllerRef.current?.switchToMoviEngine().catch(() => {});
          }}
        />
      </OverlayShell>

      {/* Unified Subtitles & Transcript Menu */}
      <OverlayShell
        open={activeMenu === 'subtitles'}
        title="Subtitles"
        subtitle={session?.fileName || undefined}
        onClose={handleCloseActiveMenu}
        widthClass="md:w-[420px]"
      >
        <SubtitleMenu
          initialView={subtitleMenuView}
          tracks={session?.subtitleTracks ?? []}
          activeTrackId={session?.activeSubtitleTrackId ?? null}
          cues={session?.allCues ?? []}
          currentTime={session?.currentTime ?? 0}
          libassEnabled={prefs.subtitles.libassEnabled}
          renderMode={session?.subtitleRenderMode ?? 'off'}
          embeddedFonts={session?.embeddedFonts ?? []}
          subtitleDelayMs={session?.subtitleDelayMs ?? 0}
          appearance={prefs.subtitles.appearance}
          videoFileName={session?.fileName || undefined}
          autoOpenedNotice={
            subtitleAutoOpened
              ? `Your saved subtitle preference (${prefs.subtitles.language?.toUpperCase() || 'previous'}) is not in this file. Pick a track below, or close to skip prompting on the next file.`
              : null
          }
          onSelectTrack={handleSelectSubtitleTrack}
          onToggleLibass={(enabled) => {
            setPrefs((p) => ({
              ...p,
              subtitles: { ...p.subtitles, libassEnabled: enabled },
            }));
            controllerRef.current?.setLibassEnabled(enabled).catch(() => {});
          }}
          onSubtitleDelayChange={handleSubtitleDelayChange}
          onAppearanceChange={(nextAppearance) => {
            const normalized = normalizeSubtitleAppearance(nextAppearance);
            setPrefs((p) => ({
              ...p,
              subtitles: { ...p.subtitles, appearance: normalized },
            }));
          }}
          onAddExternalFile={(file) => {
            controllerRef.current?.addExternalSubtitleFile(file).catch(() => {});
          }}
          onSeek={(sec) => controllerRef.current?.seek(sec).catch(() => {})}
        />
      </OverlayShell>

      {/* Color, Shaders & Video Framing Menu */}
      <OverlayShell
        open={activeMenu === 'video'}
        title="Color & Shaders"
        clearBackdrop
        subtitle={
          session?.anime4kMode && session.anime4kMode !== 'off'
            ? `${session.anime4kMode === 'lite' ? 'Lite' : 'Mode ' + session.anime4kMode} · ${session.diagnostics.resolution}`
            : session?.diagnostics.resolution || undefined
        }
        onClose={handleCloseActiveMenu}
        widthClass="md:w-[430px]"
      >
        <VideoMenu
          videoPref={prefs.video}
          engine={session?.engine ?? 'native'}
          actualPlaybackRate={session?.actualPlaybackRate ?? prefs.video.playbackRate}
          maxPlaybackRate={session?.maxPlaybackRate ?? 5}
          temporaryPlaybackRate={session?.temporaryPlaybackRate ?? null}
          anime4kMode={session?.diagnostics.anime4kStatus === 'active' ? session.anime4kMode : prefs.video.anime4kMode}
          anime4kQuality={prefs.video.anime4kQuality}
          anime4kStatus={session?.diagnostics.anime4kStatus ?? 'off'}
          anime4kNote={session?.diagnostics.anime4kNote}
          webgl2Supported={webgl2Supported}
          compareBypass={compareBypass}
          splitCompareActive={splitCompareActive}
          abLoop={abLoop}
          repeatVideo={repeatVideo}
          abLoopShortcutLabel={formatBindingLabel(prefs.shortcuts.abLoop ?? '')}
          frameStepBackShortcutLabel={formatBindingLabel(prefs.shortcuts.frameStepBack ?? '')}
          frameStepForwardShortcutLabel={formatBindingLabel(prefs.shortcuts.frameStepForward ?? '')}
          captureFrameShortcutLabel={formatBindingLabel(prefs.shortcuts.captureFrame ?? '')}
          getRawVideoSource={() => controllerRef.current?.getRawVideoSource() ?? null}
          onToggleCompare={() => {
            setCompareBypass((prev) => {
              const next = !prev;
              if (next) setSplitCompareActive(false);
              return next;
            });
          }}
          onToggleSplitCompare={() => {
            setSplitCompareActive((prev) => {
              const next = !prev;
              if (next) {
                setCompareBypass(false);
                announce('Split-screen Original vs Enhanced comparison active');
              } else {
                announce('Split-screen comparison closed');
              }
              return next;
            });
          }}
          onReloadPicture={canReloadPicture ? reloadPicture : undefined}
          onRefreshPicture={session && !['idle', 'opening', 'error'].includes(session.status) ? handleRefreshPicture : undefined}
          onResetVisuals={handleResetVisuals}
          onUpdateVideoPref={(updater) =>
            setPrefs((p) => ({ ...p, video: updater(p.video) }))
          }
          onPlaybackRateChange={handlePlaybackRateChange}
          onAnime4KChange={handleAnime4KChange}
          onZoomDragChange={setIsZoomDragging}
          onSetAbLoopStart={handleSetAbLoopStart}
          onSetAbLoopEnd={handleSetAbLoopEnd}
          onClearAbLoop={handleClearAbLoop}
          onToggleRepeatVideo={handleToggleRepeatVideo}
          onFrameStep={(dir) => handleFrameStep(dir)}
          onCaptureFrame={() => handleCaptureFrame()}
          sleepTimer={sleepTimer}
          sleepTimerLabel={sleepTimerLabel}
          sleepClockMs={sleepClockMs}
          initialSleepMenuOpen={videoMenuOpenSleep}
          onSelectSleepTimer={handleSelectSleepTimer}
          onAdjustSleepTimer={handleAdjustSleepTimer}
          onUpdateSleepTimerOptions={handleUpdateSleepTimerOptions}
        />
      </OverlayShell>

      {/* Mobile / Narrow Viewport Overflow Sheet ("More tools") */}
      <OverlayShell
        open={activeMenu === 'more'}
        title="More Tools"
        subtitle={session?.fileName || undefined}
        onClose={handleCloseActiveMenu}
        widthClass="md:w-[380px]"
      >
        <MoreToolsMenu
          onReloadPicture={canReloadPicture ? reloadPicture : undefined}
          onRefreshPicture={handleRefreshPicture}
          isDisabled={!session || session.status === 'idle' || session.status === 'opening' || session.status === 'error'}
          chaptersCount={normalizedChapters.length}
          bookmarksCount={currentFileBookmarks.length}
          hasEpisodeQueue={episodeQueue.length > 0}
          episodeCount={episodeQueue.length}
          isTemporaryPlaylist={isTemporaryPlaylist}
          hasPrevEpisode={currentEpisodeIndex > 0}
          hasNextEpisode={
            currentEpisodeIndex >= 0 && currentEpisodeIndex < episodeQueue.length - 1
          }
          animeTrackerVisible={true}
          animeMatchSummary={
            currentTrackingRecord
              ? `${currentTrackingRecord.match.title}${
                  currentTrackingRecord.match.episode != null
                    ? ` · ${currentTrackingRecord.match.episode}`
                    : ''
                }`
              : null
          }
          showTouchPanic={
            prefs.schoolMode.enabled && prefs.schoolMode.showTouchPanicButton
          }
          isNativePiP={Boolean(session?.isNativePiP)}
          sleepTimerLabel={sleepTimerLabel}
          onOpenMenu={(m) => {
            setSubtitleAutoOpened(false);
            setVideoMenuOpenSleep(false);
            if (m === 'subtitles') setSubtitleMenuView('tracks');
            setActiveMenu(m);
            bumpActivity();
          }}
          onOpenSleepSettings={handleOpenSleepQuickSettings}
          onSkip={(delta) => {
            const cur = controllerRef.current?.getSnapshot().currentTime ?? 0;
            controllerRef.current?.seek(Math.max(0, cur + delta)).catch(() => {});
            flashHud(delta < 0 ? 'back' : 'fwd', delta < 0 ? `${delta}s` : `+${delta}s`);
            bumpActivity();
          }}
          onPrevEpisode={() => {
            if (currentEpisodeIndex > 0) handleSelectEpisode(currentEpisodeIndex - 1);
          }}
          onNextEpisode={() => {
            if (currentEpisodeIndex >= 0 && currentEpisodeIndex < episodeQueue.length - 1) {
              handleSelectEpisode(currentEpisodeIndex + 1);
            }
          }}
          onTogglePiPOrMini={handleTogglePiPOrMini}
          onOpenFile={triggerFilePicker}
          onPanic={handlePanicRedirect}
          onClose={handleCloseActiveMenu}
        />
      </OverlayShell>

      {authNotice && (
        <div role="status" className="fixed left-1/2 top-4 z-[80] -translate-x-1/2 flex items-center gap-3 w-[min(90vw,420px)] bg-[#0F172A] border border-white/15 rounded-xl p-3 text-sm shadow-xl">
          {authNotice}
          <button type="button" onClick={() => setAuthNotice('')} aria-label="Dismiss account notice" className="ml-auto p-2"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Anime Tracking Menu */}
      <OverlayShell
        open={activeMenu === 'anime'}
        title="Anime Tracking"
        subtitle={session?.fileName || undefined}
        onClose={handleCloseActiveMenu}
        widthClass="md:w-[420px]"
      >
        <AnimeTrackerPanel
          providers={providers}
          parsedFilename={parsedFilename}
          currentRecord={currentTrackingRecord}
          sameShowFallback={sameShowFallback}
          searchResults={animeSearchResults}
          searching={animeSearching}
          searchError={animeSearchError}
          isProxied={proxyInfo.isProxied}
          onUpdateProvider={(id, updater) =>
            setProviders((prev) => ({ ...prev, [id]: updater(prev[id]) }))
          }
          onSearch={handleAnimeSearch}
          onConfirmMatch={handleConfirmAnimeMatch}
          onSkipTracking={() => {
            setAnimeSuggestionDismissed(true);
            setActiveMenu(null);
          }}
          onRetryProvider={handleRetryProviderSync}
        />
      </OverlayShell>

      {/* Timestamp Bookmarks Menu */}
      <OverlayShell
        open={activeMenu === 'bookmarks'}
        title="Bookmarks"
        subtitle={session?.fileName || undefined}
        onClose={handleCloseActiveMenu}
        widthClass="md:w-[420px]"
      >
        <BookmarksMenu
          currentTime={session?.currentTime ?? 0}
          duration={session?.duration ?? 0}
          bookmarks={currentFileBookmarks}
          recentlySavedBookmark={recentlySavedBookmark}
          fileName={session?.fileName}
          shortcutLabel={formatBindingLabel(prefs.shortcuts.addBookmark ?? '')}
          thumbnailSampler={thumbnailSampler}
          onCaptureCurrentFrame={handleCaptureCurrentBookmarkFrame}
          onAddBookmark={handleAddBookmark}
          onJumpToBookmark={(sec) => {
            handleJumpToBookmark(sec);
            setActiveMenu(null);
          }}
          onSeekBookmarkInMenu={handleJumpToBookmark}
          onRenameBookmark={(bookmarkId, nextLabel) => {
            if (session?.fileId) {
              handleRenameBookmark(session.fileId, bookmarkId, nextLabel);
            }
          }}
          onUpdateBookmark={(bookmarkId, patch) => {
            if (session?.fileId) {
              handleUpdateBookmark(session.fileId, bookmarkId, patch);
            }
          }}
          onDeleteBookmark={(bookmarkId) => {
            if (session?.fileId) {
              handleDeleteBookmark(session.fileId, bookmarkId);
            }
          }}
          onImportBookmarks={session?.fileId ? handleImportBookmarks : undefined}
        />
      </OverlayShell>

      {/* Searchable Dynamic Keyboard Shortcuts Overlay */}
      <OverlayShell
        open={activeMenu === 'shortcuts'}
        title="Keyboard Shortcuts"
        subtitle="Live bindings & search"
        onClose={handleCloseActiveMenu}
        align="center"
        widthClass="md:w-[540px]"
        modal
      >
        <ShortcutsOverlayMenu
          shortcuts={prefs.shortcuts}
          schoolMode={prefs.schoolMode}
          onOpenShortcutSettings={() => {
            setSettingsTab('shortcuts');
            setActiveMenu('settings');
          }}
        />
      </OverlayShell>

      {/* Settings Modal (Gestures, Bookmarks, Shortcuts, School Mode, Anime Sync, Diagnostics) */}
      <OverlayShell
        open={activeMenu === 'settings'}
        title="Settings"
        subtitle="Heavenly Player"
        onClose={handleCloseActiveMenu}
        align="center"
        widthClass="md:w-[560px]"
        modal
        disableEscapeClose={isRemappingShortcut}
      >
        <SettingsModal
          initialTab={settingsTab}
          gestures={prefs.gestures}
          showSkipCues={prefs.video.showSkipCues}
          autoSkipIntroDetection={prefs.video.autoSkipIntroDetection}
          showBatteryOverlay={prefs.video.showBatteryOverlay}
          showShortcutOverlay={prefs.video.showShortcutOverlay}
          visualizerEnabled={prefs.audio.showAudioVisualizer}
          shortcuts={prefs.shortcuts}
          schoolMode={prefs.schoolMode}
          providers={providers}
          diagnostics={
            session?.diagnostics ?? {
              engine: 'movi',
              container: '—',
              fileName: '',
              fileSizeBytes: 0,
              videoCodec: '—',
              videoDecoder: '—',
              resolution: '—',
              sourceFps: null,
              measuredFps: null,
              displayHz: null,
              framesPresented: 0,
              framesDropped: 0,
              audioCodec: '—',
              audioChannels: 0,
              audioSampleRate: 0,
              audioGraphStatus: 'direct',
              subtitleRenderMode: 'off',
              embeddedFonts: [],
              anime4kStatus: 'off',
            }
          }
          proxyHint={proxyInfo.hint}
          activeFileId={session?.fileId ?? null}
          activeFileName={session?.fileName ?? ''}
          currentTimeSec={session?.currentTime ?? 0}
          allBookmarks={allBookmarks}
          onAddBookmark={handleAddBookmark}
          onJumpToBookmark={(sec) => {
            handleJumpToBookmark(sec);
            setActiveMenu(null);
          }}
          onDeleteBookmark={handleDeleteBookmark}
          onUpdateGestures={(updater: (prev: GestureSettings) => GestureSettings) =>
            setPrefs((p) => ({ ...p, gestures: updater(p.gestures) }))
          }
          onToggleSkipCues={(enabled) =>
            setPrefs((p) => ({ ...p, video: { ...p.video, showSkipCues: enabled } }))
          }
          onToggleAutoSkipIntro={(enabled) =>
            setPrefs((p) => ({ ...p, video: { ...p.video, autoSkipIntroDetection: enabled } }))
          }
          onToggleBatteryOverlay={(enabled) =>
            setPrefs((p) => ({ ...p, video: { ...p.video, showBatteryOverlay: enabled } }))
          }
          onToggleShortcutOverlay={(enabled) =>
            setPrefs((p) => ({ ...p, video: { ...p.video, showShortcutOverlay: enabled } }))
          }
          onToggleVisualizer={(enabled) =>
            setPrefs((p) => ({ ...p, audio: { ...p.audio, showAudioVisualizer: enabled } }))
          }
          onUpdateShortcuts={(next: ShortcutMap) =>
            setPrefs((p) => ({ ...p, shortcuts: next }))
          }
          onUpdateSchoolMode={(updater: (prev: SchoolModeSettings) => SchoolModeSettings) =>
            setPrefs((p) => ({ ...p, schoolMode: updater(p.schoolMode) }))
          }
          onUpdateProvider={(id, updater) =>
            setProviders((prev) => ({ ...prev, [id]: updater(prev[id]) }))
          }
          onTestPanic={handlePanicRedirect}
          onExportProfile={() => {
            const json = exportPlayerProfileBackup(prefs, fileStore.bookmarks);
            const filename = buildProfileBackupFilename();
            const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            announce('Exported Heavenly Player profile backup');
            return true;
          }}
          onImportProfile={(rawJson: string) => {
            const parsed = parsePlayerProfileBackup(rawJson);
            if (!parsed.ok) return parsed;
            setPrefs(parsed.preferences);
            if (Object.keys(parsed.bookmarksByFile).length > 0) {
              setFileStore((prev) => {
                const nextBookmarks: PerFileStore['bookmarks'] = { ...prev.bookmarks };
                for (const [fileId, importedList] of Object.entries(parsed.bookmarksByFile)) {
                  const existing = nextBookmarks[fileId] ?? [];
                  const byKey = new Map<string, PerFileStore['bookmarks'][string][number]>();
                  for (const bm of existing) {
                    byKey.set(`${bm.id}`, bm);
                  }
                  for (const bm of importedList) {
                    byKey.set(`${bm.id}`, bm);
                  }
                  nextBookmarks[fileId] = Array.from(byKey.values()).sort(
                    (a, b) => a.timeSec - b.timeSec
                  );
                }
                return { ...prev, bookmarks: nextBookmarks };
              });
            }
            const parts: string[] = ['Restored preferences'];
            if (parsed.customPresetsCount > 0) {
              parts.push(
                `${parsed.customPresetsCount} custom preset${parsed.customPresetsCount === 1 ? '' : 's'}`
              );
            }
            if (parsed.reboundShortcutsCount > 0) {
              parts.push(
                `${parsed.reboundShortcutsCount} shortcut${parsed.reboundShortcutsCount === 1 ? '' : 's'}`
              );
            }
            if (parsed.bookmarksCount > 0) {
              parts.push(
                `${parsed.bookmarksCount} bookmark${parsed.bookmarksCount === 1 ? '' : 's'}`
              );
            }
            const summary = `${parts.join(', ')}.`;
            announce(summary);
            return { ok: true, summary };
          }}
          onRemappingStateChange={setIsRemappingShortcut}
        />
      </OverlayShell>

      {/* Continue Watching 5-Video Carousel Modal */}
      <ContinueWatchingModal
        open={continueCarouselOpen}
        items={recentlyWatched}
        initialFileId={continueCarouselInitialId}
        readyFileIds={readyContinueFileIds}
        onClose={() => { setContinueCarouselOpen(false); setReloadTarget(null); }}
        onJumpInstant={handleJumpInstantContinueItem}
        recoveryId={reloadTarget?.fileId}
        onReimport={handleReimport}
        onResumeUrl={(url, record) => {
          handleOpenUrlStream(url, {
            displayName: record.fileName,
            fileId: record.fileId,
            sourceKind: 'url',
            sourceUrl: url,
            resumeAtSec: record.positionSec,
          }).catch(() => {});
        }}
        onSubmitCustomLink={(rawLink, record) => handleOpenMediaLink(rawLink, record)}
        onRemove={handleRemoveRecentlyWatched}
      />

      {/* Sequenced Blocking Modals */}
      <ResumeModal
        record={pendingResume}
        onContinue={handleResumeContinue}
        onStartOver={handleResumeStartOver}
      />

      <WatchConfirmModal
        open={watchConfirmOpen}
        match={currentTrackingRecord?.match ?? null}
        skipWarning={skipWarning}
        onConfirmWatched={handleConfirmEpisodeWatched}
        onDismiss={handleDismissWatchConfirm}
      />
    </div>
    </MotionConfig>
  );
}

import { findResumeFile, readReload, rememberReload, clearReload } from './localRecovery';
import { styleAssDialogue } from './subtitleStyleLogic';
import { levelerGain, speechBands } from './audioLogic';
import { buildMalAuth, completeMalAuth } from './animeTracker';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  computeFileFingerprint,
  createUpdatedResumeRecord,
  shouldOfferResume,
} from './fileIdentity';
import {
  extractShowTitleFromEpisodeGroup,
  mergeSeriesEpisodeMetadata,
  parseAniListMediaEpisodeMetadata,
  parseAniListStreamingEpisodeTitle,
  parseAniZipEpisodeMetadata,
  parseJikanEpisodeVideosMetadata,
  pickBestAniListSearchCandidate,
  resolveGroupMetadataQuerySpec,
  resolveMetadataPosterForEpisode,
  sanitizeRemotePosterUrl,
} from './animeEpisodePosterLogic';
import { AnimeEpisodePosterFetcher } from '../engine/animeEpisodePosterFetcher';
import {
  applyExplicitSubtitleChoice,
  applySubtitlePickerDismissed,
  buildSubtitleExportFilename,
  computeAlignedSubtitleDelayMs,
  exportCuesToSrt,
  exportCuesToVtt,
  filterTranscriptCues,
  findPrimaryActiveCueIndex,
  formatSrtTimestamp,
  formatVttTimestamp,
  parseAssToCues,
  parseSrtOrVttToCues,
  resolveInitialSubtitleSelection,
  splitTranscriptMatchSegments,
} from './subtitleLogic';
import {
  clampVolumeBoostPct,
  computeEqHeadroomGain,
  computeMasterAudioBusParams,
  createDefaultEqSettings,
  formatEffectiveVolumeLabel,
  normalizeLoudnessMode,
  pickPreferredAudioTrack,
} from './audioLogic';
import {
  classifyAudioRole,
  classifySubtitleRole,
  formatPlaybackDiagnosticsReport,
  normalizeLanguage,
} from './format';
import { parseMediaFilename } from './filenameParser';
import {
  buildPendingSyncResults,
  buildSameShowFallback,
  computeAnimeSyncBadgeState,
  planWatchedMutation,
  planWatchingMutation,
  shouldPromptWatchedOnEnded,
  syncWithProviders,
  type ProviderAdapter,
} from './animeTracker';
import {
  buildBookmarkExportFilename,
  exportBookmarksToCsv,
  exportBookmarksToJson,
  escapeCsvField,
  parseBookmarksImportContent,
  parseBookmarkTimestampToSec,
  parseCsvRecords,
} from './bookmarkExportLogic';
import { normalizeBatteryReading } from './batteryLogic';
import {
  buildBrowserMediaMetadata,
  buildSafeMediaPositionState,
} from './browserMediaSession';
import {
  adjustSleepTimerMinutes,
  clampSleepMinutes,
  computeSleepFadeVolume,
  createEndOfEpisodeSleepTimer,
  createOffSleepTimer,
  createTimedSleepTimer,
  formatSleepTimerCountdown,
  formatSleepTimerLabel,
  formatSleepTriggerClockTime,
  getSleepTimerProgress,
  getSleepTimerRemainingSec,
  normalizeSleepAction,
  updateSleepTimerOptions,
} from './sleepTimerLogic';
import {
  clampSplitPositionPct,
  computeMiniPlayerKeyboardSeekTime,
  computeMiniPlayerProgressPct,
  computeMiniPlayerSeekTime,
  computeSplitPointerPct,
  computeSplitRawClipPath,
  formatSplitEnhancementSummary,
  getSplitSideLabels,
  hasActiveVisualEnhancement,
  shouldShowMiniPlayerControls,
  stepSplitPositionPct,
} from './splitCompareLogic';
import {
  applyShortcutRebind,
  createDefaultShortcuts,
  findShortcutConflicts,
  formatBindingLabel,
  matchShortcutAction,
  mergeSavedShortcuts,
  SHORTCUT_DEFINITIONS,
  validateShortcutBinding,
} from './shortcuts';
import {
  clampSubtitleFontScalePct,
  completeBasicSubtitleFadeOut,
  computeSubtitleBottomClass,
  computeSubtitleOverlayStyle,
  DEFAULT_SUBTITLE_APPEARANCE,
  EMPTY_SUBTITLE_FADE_SNAPSHOT,
  getSubtitleCueSignature,
  isDefaultSubtitleAppearance,
  normalizeSubtitleAppearance,
  SUBTITLE_FADE_IN_MS,
  SUBTITLE_FADE_OUT_MS,
  transitionBasicSubtitleFadeState,
} from './subtitleStyleLogic';
import {
  advanceAbLoop,
  buildFrameCaptureFilename,
  computeAbLoopVisualRange,
  computeFrameStepTarget,
  DEFAULT_FALLBACK_FPS,
  EMPTY_AB_LOOP,
  formatRemainingTime,
  getAbLoopPhase,
  getAbLoopWrapTarget,
  MIN_AB_LOOP_SPAN_SEC,
  parseTimestampJumpInput,
  resolveUpNextEpisode,
  setAbLoopEnd,
  setAbLoopStart,
} from './playbackToolsLogic';
import {
  buildProfileBackupFilename,
  exportPlayerProfileBackup,
  parsePlayerProfileBackup,
} from './profileBackupLogic';
import type { FileTrackingRecord } from '../types/player';
import {
  createDefaultPreferences,
  loadPerFileStore,
  loadPreferences,
  loadProviders,
  loadRecentFolders,
  savePerFileStore,
} from './storage';
import {
  computePrunedRecordIds,
  mergeResumeRecord,
  mergeResumeRecordMaps,
  normalizeStoredProgressRecord,
  removeProgressRecordFromMap,
  shouldPersistProgressUpdate,
  toggleEpisodeWatchedRecord,
} from './progressSyncLogic';
import {
  clampMediaReadyState,
  computeBufferedAheadSeconds,
  estimateBufferingProgress,
  getReadyStateStageLabel,
} from './bufferingLogic';
import {
  appendCapturedError,
  formatErrorDiagnosticReport,
  isIgnorableBrowserNoise,
  normalizeCapturedError,
} from './errorDiagnosticsLogic';
import {
  createDefaultSchoolMode,
  DEFAULT_APP_TITLE,
  resolveEffectiveTabIdentity,
  validatePanicRedirectUrl,
} from './schoolMode';
import {
  computePosterDimensions,
  computePosterSampleTime,
  evictPosterCacheLru,
  filterEpisodeGroupsByQuery,
  formatEpisodeBadgeMeta,
  formatEpisodeCardDisplay,
  getEpisodePosterCacheKey,
  normalizeEpisodesViewMode,
  resolveEpisodePosterUrl,
  shouldSampleEpisodePosters,
  splitEpisodeMatchSegments,
} from './episodePosterLogic';
import { computeDisplayedVideoRect, computeMagnifierSample } from './magnifierLogic';
import { getAnime4KShaderFiles, HOOK_MAIN, liteOutputSize, planChain, poolTextures, shaderBufferBytes, usesMobileAppleGpu } from './anime4kChain';
import { buildFragmentSource, parseHookPasses } from './mpvHooks';
import {
  applyNonlinearGammaChannel,
  buildVideoColorFilterCss,
  warmthGain,
  BUILT_IN_VISUAL_PRESETS,
  migrateAnimeLook,
  createCustomVisualPreset,
  deleteCustomPresetList,
  renameCustomPresetList,
  resolveCustomPresetApplication,
  updateCustomPresetList,
} from './colorPresetLogic';
import {
  computeHoldBoostRate,
  getEngineMaxPlaybackRate,
  resolvePlaybackRate,
  stepPlaybackRate,
} from './playbackRateLogic';
import {
  activateHoldSpeedGesture,
  advanceGestureMove,
  createDefaultGestureSettings,
  finishGestureSequence,
  startGestureSequence,
} from './gestureLogic';
import {
  activateLockControl,
  createUnlockedState,
  expireUnlockConfirmation,
  UNLOCK_CONFIRM_WINDOW_MS,
} from './lockLogic';
import {
  buildSortedEpisodeQueue,
  buildTemporaryDropPlaylist,
  formatSeasonQueueSummary,
  getLocalFileSidecarKey,
  groupEpisodesBySeason,
  inferFolderLabel,
  isExternalSubtitleFilename,
  matchReimportedFileConservatively,
  matchSidecarSubtitlesForVideo,
  parseFallbackSeasonEpisodeFromFilename,
  parseSeasonFromFolderPath,
  removeEpisodeFromQueue,
  resolveCompanionSubtitlesForDrop,
  resolveCompanionSubtitlesForFolder,
} from './folderLogic';
import {
  readFolderMediaEntriesFromDirectoryHandle,
  readPlayableFilesFromDirectoryHandle,
} from './folderStore';
import {
  buildShortcutMenuEntries,
  filterShortcutMenuEntries,
  findFallbackCategoryMatches,
  getShortcutCategoryCounts,
  groupShortcutMenuEntries,
  isShortcutKeycapMatched,
  resolveNextShortcutCategoryTab,
  splitShortcutMatchSegments,
} from './shortcutMenuLogic';
import {
  extractConfidentSkipCues,
  filterChapters,
  findActiveChapter,
  findActiveSkipCue,
  getChapterProgressRatio,
  normalizeChaptersForDisplay,
  resolveChapterStepTarget,
  splitChapterMatchSegments,
} from './chapterLogic';
import {
  computePreviewCardPosition,
  computeThumbnailBucketStep,
  computeThumbnailDimensions,
  evictLruEntries,
  findNearestCachedThumbnail,
  quantizeThumbnailTime,
} from './seekThumbnailLogic';
import { analyzeFrequencySpectrum } from './audioVisualizerLogic';
import {
  findInitialCarouselIndex,
  pruneResumeThumbnails,
  resolveCarouselIndexAfterRemoval,
  selectRecentlyWatched,
  stepCarouselIndex,
} from './recentlyWatchedLogic';
import {
  AUTO_SKIP_DELTA_SEC,
  computeMeanFrameLuma,
  computeTimeDomainRms,
  createIntroDetectorState,
  dismissIntroSuggestion,
  evaluateIntroTransitionSample,
} from './introDetectorLogic';
import {
  parseMediaLinkInput,
  parseTorrentBytes,
  resolveTorrentBridgeUrl,
} from './mediaLinkLogic';
import {
  clampBookmarkScrubTime,
  collectBookmarkTags,
  computeInlineThumbnailScrubTime,
  deleteBookmarkFromMap,
  filterBookmarks,
  findActiveBookmarkId,
  formatBookmarkTimeDelta,
  getAllBookmarksFlattened,
  mergeImportedBookmarksForFile,
  normalizeBookmarkTags,
  renameBookmarkInMap,
  resolveBookmarkStepTarget,
  updateBookmarkInMap,
  upsertBookmarkForFile,
} from './bookmarkLogic';
import {
  exportAllBookmarksToMarkdown,
  exportBookmarksToMarkdown,
  parseBookmarkMarkdown,
  sanitizeMarkdownHref,
  stripBookmarkMarkdown,
} from './bookmarkMarkdown';
import {
  createShortcutToastPayload,
  parseBindingKeycaps,
  SHORTCUT_REPEAT_WINDOW_MS,
} from './shortcutOverlayLogic';
import {
  clampProgressPct,
  isPendingSeekResolved,
  shouldTreatDeltaAsSeekJump,
  stepSmoothSeekPercent,
} from './seekSmoothLogic';
import {
  BOOKMARK_BADGE_SPRING,
  BOOKMARK_MARKER_SPRING,
  classifyActiveMenuSurface,
  computeMiniPlayerCornerAnchor,
  computePlayerStageLayout,
  DRAWER_CONTENT_SPRING,
  DRAWER_EXIT_EASE,
  DRAWER_EXIT_SPRING,
  DRAWER_SCALE_SPRING,
  DRAWER_SLIDE_SPRING,
  EPISODE_ITEM_ENTRANCE_SPRING,
  EPISODE_ITEM_HOVER_SPRING,
  formatPlayerStageTransform,
  FULL_WINDOW_STAGE_SPRING,
  getBookmarkMarkerMotionSpec,
  getBookmarkSaveBadgeMotionSpec,
  getDrawerExitSpringWithVelocity,
  getEpisodeItemMotionSpec,
  getFullWindowScaleImpulse,
  getFullWindowStageTransition,
  getIdleBackdropMotionSpec,
  getMenuSurfaceMotionSpec,
  getMiniPlayerCornerClasses,
  getMiniPlayerLayoutTransition,
  getOverlayPresentationMotionSpec,
  getStageModeShellMotionSpec,
  getStageOverlayTransition,
  getTopChromeMotionSpec,
  getTransportBarMotionSpec,
  HUD_BADGE_SPRING,
  IDLE_BACKDROP_SPRING,
  MAX_EPISODE_STAGGER_ITEMS,
  MINI_PLAYER_BORDER_SPRING,
  MINI_PLAYER_LAYOUT_SPRING,
  MODAL_SURFACE_SPRING,
  POPOVER_SURFACE_SPRING,
  resolveMiniPlayerSnapCorner,
  resolveOverlayPresentation,
  resolvePlayerStageMode,
  resolveTablistNavigationIndex,
  shouldDismissDrawerOnSwipe,
  shouldHideStageCursor,
  shouldKeepControlsVisible,
  STAGE_OVERLAY_SPRING,
  TRANSPORT_ENTER_EASE,
  TRANSPORT_EXIT_EASE,
} from './layoutTransitionLogic';
import type {
  AnimeProviderId,
  ConfirmedAnimeMatch,
  MediaAudioTrack,
  MediaSubtitleTrack,
  ProviderConnectionConfig,
  ResumeRecord,
  SubtitlePreference,
  VideoBookmark,
} from '../types/player';

test('filenameParser extracts anime release metadata cleanly', () => {
  const res = parseMediaFilename(
    '[Group] Example Anime - 03v2 (1080p HEVC AAC) [AB12CD34].mkv'
  );
  assert.equal(res.releaseGroup, 'Group');
  assert.equal(res.cleanedTitle, 'Example Anime');
  assert.equal(res.episode, 3);
  assert.equal(res.releaseVersion, 2);
  assert.equal(res.resolution, '1080p');
  assert.equal(res.videoCodec, 'HEVC');
  assert.equal(res.audioCodec, 'AAC');
  assert.equal(res.checksum, 'AB12CD34');
  assert.equal(res.isLikelyAnime, true);
  assert.equal(res.needsReview, false);
});

test('filenameParser handles western S02E03 without auto-classifying as anime', () => {
  const res = parseMediaFilename('Example.Show.S02E03.1080p.WEB-DL.mkv');
  assert.equal(res.cleanedTitle, 'Example Show');
  assert.equal(res.season, 2);
  assert.equal(res.episode, 3);
  assert.equal(res.isWesternTvPattern, true);
  assert.equal(res.isLikelyAnime, false);
  assert.equal(res.needsReview, true);
});

test('filenameParser flags episode ranges, specials, absolute numbering, and untitled files for review', () => {
  const range = parseMediaFilename('Example Anime - 03-04.mkv');
  assert.equal(range.episode, 3);
  assert.equal(range.episodeEnd, 4);
  assert.equal(range.needsReview, true);

  const special = parseMediaFilename('[Fansub] Example Anime OVA 01 [720p].mkv');
  assert.equal(special.isSpecial, true);
  assert.equal(special.needsReview, true);

  const abs = parseMediaFilename('[Sub] Long Running Show - 115 (1080p).mkv');
  assert.equal(abs.episode, 115);
  assert.equal(abs.isAbsoluteNumbering, true);
  assert.equal(abs.needsReview, true);

  const untitled = parseMediaFilename('untitled.mkv');
  assert.equal(untitled.episode, null);
  assert.equal(untitled.needsReview, true);
});

test('fileIdentity matches renamed identical blobs and separates same-name different blobs', async () => {
  const bytesA = new Uint8Array(64 * 1024).fill(42);
  const bytesB = new Uint8Array(64 * 1024).fill(99);

  const fileA1 = new Blob([bytesA]);
  const fileA2Renamed = new Blob([bytesA]);
  const fileB = new Blob([bytesB]);

  const idA1 = await computeFileFingerprint(fileA1);
  const idA2 = await computeFileFingerprint(fileA2Renamed);
  const idB = await computeFileFingerprint(fileB);

  assert.equal(idA1, idA2);
  assert.notEqual(idA1, idB);

  const resumable = createUpdatedResumeRecord(idA1, 'ep1.mkv', bytesA.length, 120, 1440);
  assert.equal(shouldOfferResume(resumable), true);

  const finished = createUpdatedResumeRecord(idA1, 'ep1.mkv', bytesA.length, 1438, 1440);
  assert.equal(finished.completed, true);
  assert.equal(shouldOfferResume(finished), false);
});

test('subtitleLogic parses ASS/SRT, handles overlapping cues, and computes signed alignment offsets', () => {
  const ass = `
[Script Info]
Title: Test
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 1,0:00:00.50,0:00:05.00,Sign,,0,0,0,,{\\an8}CHAPTER 1
Dialogue: 0,0:00:02.00,0:00:04.00,Default,Hero,0,0,0,,Hello\\Nworld!
`;
  const cues = parseAssToCues(ass);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'CHAPTER 1');
  assert.equal(cues[1].text, 'Hello\nworld!');

  // At t=2.5s both Sign and Default overlap; Dialogue should take primary highlight
  const primary = findPrimaryActiveCueIndex(cues, 2.5, 0);
  assert.equal(cues[primary].text, 'Hello\nworld!');

  // Aligning a cue originally at 2.0s to captured playhead 3.25s => +1250 ms
  assert.equal(computeAlignedSubtitleDelayMs(3.25, cues[1].start), 1250);
  // Aligning to 1.5s => -500 ms (earlier)
  assert.equal(computeAlignedSubtitleDelayMs(1.5, cues[1].start), -500);

  const srt = `1\n00:00:01,000 --> 00:00:03,500\n<i>Line one</i>\n\n2\n00:00:04,000 --> 00:00:06,000\nLine two`;
  const srtCues = parseSrtOrVttToCues(srt);
  assert.equal(srtCues.length, 2);
  assert.equal(srtCues[0].text, 'Line one');
});

test('subtitle preference auto-picker opens once when missing, suppresses next file on dismiss, and respects explicit Off', () => {
  const jpTrack: MediaSubtitleTrack = {
    id: 'emb:1',
    engineTrackId: 1,
    source: 'embedded',
    format: 'ass',
    language: 'ja',
    languageLabel: 'Japanese',
    label: 'Japanese · Full Dialogue',
    role: 'dialogue',
    isImageBased: false,
    active: false,
  };
  const enTrack: MediaSubtitleTrack = {
    id: 'emb:2',
    engineTrackId: 2,
    source: 'embedded',
    format: 'ass',
    language: 'en',
    languageLabel: 'English',
    label: 'English · Full Dialogue',
    role: 'dialogue',
    isImageBased: false,
    active: false,
  };

  let pref: SubtitlePreference = {
    enabled: true,
    language: 'en',
    role: 'dialogue',
    libassEnabled: true,
    suppressNextAutoPicker: false,
    appearance: { ...DEFAULT_SUBTITLE_APPEARANCE },
  };

  // File 1 lacks English -> auto-open picker
  const r1 = resolveInitialSubtitleSelection([jpTrack], pref);
  assert.equal(r1.selectedTrack, null);
  assert.equal(r1.shouldOpenPicker, true);

  // Viewer dismisses picker without choosing -> keeps 'en' preference, sets suppressNextAutoPicker
  pref = applySubtitlePickerDismissed(r1.nextPreference);
  assert.equal(pref.language, 'en');
  assert.equal(pref.enabled, true);
  assert.equal(pref.suppressNextAutoPicker, true);

  // File 2 also lacks English -> suppressed! Does not auto-open picker
  const r2 = resolveInitialSubtitleSelection([jpTrack], pref);
  assert.equal(r2.shouldOpenPicker, false);
  assert.equal(r2.reason, 'missing-suppressed');

  // File 3 HAS English -> still auto-matches saved preference!
  const r3 = resolveInitialSubtitleSelection([jpTrack, enTrack], r2.nextPreference);
  assert.equal(r3.selectedTrack?.id, 'emb:2');
  assert.equal(r3.shouldOpenPicker, false);

  // Explicit Off stays Off and never opens picker
  const offPref = applyExplicitSubtitleChoice(pref, null);
  const r4 = resolveInitialSubtitleSelection([enTrack], offPref);
  assert.equal(r4.selectedTrack, null);
  assert.equal(r4.shouldOpenPicker, false);
  assert.equal(r4.reason, 'explicit-off');
});

test('audioLogic normalizes languages, avoids commentary trap, and computes EQ headroom', () => {
  assert.deepEqual(normalizeLanguage('jpn', ''), { code: 'ja', label: 'Japanese' });
  assert.deepEqual(normalizeLanguage('und', 'English Dub 5.1'), { code: 'en', label: 'English' });
  assert.equal(classifyAudioRole('Director Commentary'), 'commentary');
  assert.equal(classifySubtitleRole('Signs & Songs'), 'signs');

  const tracks: MediaAudioTrack[] = [
    {
      id: 0,
      language: 'ja',
      languageLabel: 'Japanese',
      label: 'Japanese Stereo',
      role: 'main',
      codec: 'aac',
      channels: 2,
      sampleRate: 48000,
      active: false,
    },
    {
      id: 1,
      language: 'en',
      languageLabel: 'English',
      label: 'English Commentary',
      role: 'commentary',
      codec: 'aac',
      channels: 2,
      sampleRate: 48000,
      active: false,
    },
  ];

  // Even when preferredLanguage is 'en', must NOT pick English Commentary over Japanese main audio
  const chosen = pickPreferredAudioTrack(tracks, 'en');
  assert.equal(chosen?.id, 0);

  // EQ headroom attenuates when boosting, stays 1.0 when bypassed
  assert.equal(
    computeEqHeadroomGain({ bypass: true, preset: 'cinema', bands: [6, 3, 0, 2, 4] }),
    1.0
  );
  assert.ok(
    computeEqHeadroomGain({ bypass: false, preset: 'cinema', bands: [6, 3, 0, 2, 4] }) < 1.0
  );
});

test('[Mock Provider Test] animeTracker preserves rewatch/completed state, guards skipped episodes, and isolates partial provider failures', async () => {
  // Plan watching: does not alter COMPLETED or REPEATING
  assert.equal(planWatchingMutation({ status: 'COMPLETED', progress: 25 }).shouldWrite, false);
  assert.equal(planWatchingMutation({ status: 'REPEATING', progress: 4 }).shouldWrite, false);
  assert.equal(planWatchingMutation({ status: 'PLANNING', progress: 0 }).nextStatus, 'CURRENT');

  // Plan watched: preserves higher progress & detects skipped episodes
  assert.equal(
    planWatchedMutation({
      episode: 3,
      existing: { status: 'CURRENT', progress: 8 },
    }).shouldWrite,
    false
  );
  const skipCheck = planWatchedMutation({
    episode: 5,
    existing: { status: 'CURRENT', progress: 2 },
  });
  assert.equal(skipCheck.requiresSkipConfirmation, true);
  assert.deepEqual(skipCheck.skippedEpisodes, [3, 4]);

  // Fake providers: AniList succeeds, MAL fails -> partial failure + independent retry + disable stops writes
  let anilistWrites = 0;
  let malWrites = 0;
  let failMal = true;

  const mockAniList: ProviderAdapter = {
    id: 'anilist',
    async searchAnime() {
      return [];
    },
    async getEntryState() {
      return { status: 'CURRENT', progress: 2 };
    },
    async updateListEntry(_id, payload) {
      anilistWrites += 1;
      return { progress: payload.progress ?? 2, status: payload.status };
    },
  };

  const mockMal: ProviderAdapter = {
    id: 'mal',
    async searchAnime() {
      return [];
    },
    async getEntryState() {
      if (failMal) throw new Error('Mock MAL network timeout');
      return { status: 'CURRENT', progress: 2 };
    },
    async updateListEntry(_id, payload) {
      malWrites += 1;
      return { progress: payload.progress ?? 2, status: payload.status };
    },
  };

  const configs: Record<AnimeProviderId, ProviderConnectionConfig> = {
    anilist: { enabled: true, connected: true, accessToken: 'test-token-a' },
    mal: { enabled: true, connected: true, accessToken: 'test-token-m', connectorUrl: 'https://example.test' },
  };
  const match: ConfirmedAnimeMatch = {
    title: 'Sample Anime',
    anilistId: 101,
    malId: 202,
    episode: 3,
    totalEpisodes: 12,
    confirmedAt: Date.now(),
    source: 'detected',
  };

  const firstRun = await syncWithProviders({
    mode: 'watched',
    match,
    configs,
    adapters: { anilist: mockAniList, mal: mockMal },
  });
  assert.equal(firstRun.results.anilist?.status, 'synced');
  assert.equal(firstRun.results.mal?.status, 'error');
  assert.equal(anilistWrites, 1);
  assert.equal(malWrites, 0);

  // Re-running with MAL disabled stops MAL write and keeps AniList idempotent (no duplicate write!)
  failMal = false;
  const secondRun = await syncWithProviders({
    mode: 'watched',
    match,
    configs: {
      ...configs,
      mal: { ...configs.mal, enabled: false },
    },
    adapters: { anilist: mockAniList, mal: mockMal },
    existingResults: firstRun.results,
  });
  assert.equal(anilistWrites, 1, 'AniList write must remain idempotent');
  assert.equal(malWrites, 0, 'Disabled MAL provider must not write');
  assert.equal(secondRun.results.mal?.status, 'disabled');

  // Same-show fallback suggests Ep 4
  const fallback = buildSameShowFallback(match);
  assert.equal(fallback?.title, 'Sample Anime');
  assert.equal(fallback?.suggestedEpisode, 4);

  // End prompt deduplication
  assert.equal(
    shouldPromptWatchedOnEnded(
      {
        fileId: 'f1',
        match,
        markedWatching: true,
        endPromptHandled: false,
        watchedConfirmed: false,
        providerResults: {},
      },
      true
    ),
    true
  );
  assert.equal(
    shouldPromptWatchedOnEnded(
      {
        fileId: 'f1',
        match,
        markedWatching: true,
        endPromptHandled: true,
        watchedConfirmed: false,
        providerResults: {},
      },
      true
    ),
    false
  );
});

test('shortcuts and School Mode enforce conflict detection, URL validation, and strict mode gating', () => {
  const shortcuts = createDefaultShortcuts();
  assert.deepEqual(findShortcutConflicts(shortcuts, 'mute', 'Space'), ['playPause']);

  // Panic shortcut is suppressed when School Mode is off
  assert.equal(
    matchShortcutAction('Backquote', shortcuts, {
      schoolModeEnabled: false,
      panicShortcutEnabled: true,
    }),
    null
  );
  assert.equal(
    matchShortcutAction('Backquote', shortcuts, {
      schoolModeEnabled: true,
      panicShortcutEnabled: true,
    }),
    'panic'
  );

  // Redirect URL validation rejects javascript: and data: schemes
  assert.equal(validatePanicRedirectUrl('javascript:alert(1)').valid, false);
  assert.equal(validatePanicRedirectUrl('data:text/html,<h1>hi</h1>').valid, false);
  assert.equal(validatePanicRedirectUrl('https://docs.google.com').valid, true);

  // Tab identity stays default while School Mode is off, cloaks when on, and respects cloakWhenInactive
  const schoolOff = createDefaultSchoolMode();
  assert.equal(resolveEffectiveTabIdentity(schoolOff, false).title, DEFAULT_APP_TITLE);

  const schoolOn = { ...schoolOff, enabled: true, customTabTitle: 'Lecture Notes' };
  assert.equal(resolveEffectiveTabIdentity(schoolOn, false).title, 'Lecture Notes');

  const inactiveOnly = { ...schoolOn, cloakWhenInactive: true };
  assert.equal(resolveEffectiveTabIdentity(inactiveOnly, false).title, DEFAULT_APP_TITLE);
  assert.equal(resolveEffectiveTabIdentity(inactiveOnly, true).title, 'Lecture Notes');
});

test('magnifierLogic hides over letterbox bars, centers accurately on video, and clamps corners without blank pixels', () => {
  // 16:9 video (640x360) inside a 1000x800 stage -> letterboxed top/bottom
  const stage = { left: 0, top: 0, width: 1000, height: 800 };
  const geom = computeDisplayedVideoRect(stage, 640, 360, 'fit', 1, 0);
  // 1000 / (16/9) = 562.5 height -> top = 118.75, bottom = 681.25
  assert.ok(Math.abs(geom.visibleRect.height - 562.5) < 0.1);
  assert.ok(Math.abs(geom.visibleRect.top - 118.75) < 0.1);

  // Pointer in top letterbox bar (y=40) must hide lens
  const outside = computeMagnifierSample({
    pointerX: 500,
    pointerY: 40,
    stageRect: stage,
    sourceWidth: 640,
    sourceHeight: 360,
    fitMode: 'fit',
    zoomAmount: 1,
    strength: 2,
    lensDiameter: 160,
  });
  assert.equal(outside.visible, false);

  // Center of video -> norm=(0.5, 0.5), lens centered on cursor, not edge-clamped
  const center = computeMagnifierSample({
    pointerX: 500,
    pointerY: 400,
    stageRect: stage,
    sourceWidth: 640,
    sourceHeight: 360,
    fitMode: 'fit',
    zoomAmount: 1,
    strength: 2.5,
    lensDiameter: 160,
  });
  assert.equal(center.visible, true);
  assert.equal(center.clampedEdge, false);
  assert.ok(Math.abs(center.normX - 0.5) < 0.001);
  assert.ok(Math.abs(center.normY - 0.5) < 0.001);
  assert.ok(Math.abs(center.lensLeft - (500 - 80)) < 0.5);
  assert.ok(Math.abs(center.lensTop - (400 - 80)) < 0.5);

  // Near top-left corner inside visible picture -> sample stays strictly >= 0 and lens stays in frame
  const topLeft = computeMagnifierSample({
    pointerX: 6,
    pointerY: 124,
    stageRect: stage,
    sourceWidth: 640,
    sourceHeight: 360,
    fitMode: 'fit',
    zoomAmount: 1,
    strength: 2,
    lensDiameter: 160,
  });
  assert.equal(topLeft.visible, true);
  assert.equal(topLeft.clampedEdge, true);
  assert.ok(topLeft.sx >= 0 && topLeft.sy >= 0);
  assert.ok(topLeft.sx + topLeft.sw <= 640 && topLeft.sy + topLeft.sh <= 360);
  assert.ok(topLeft.lensLeft >= 0 && topLeft.lensTop >= geom.visibleRect.top - 0.01);

  // Zoom mode (2x): sampling window shrinks proportionally so magnification stays independent of full-frame zoom
  const zoomed = computeMagnifierSample({
    pointerX: 500,
    pointerY: 400,
    stageRect: stage,
    sourceWidth: 640,
    sourceHeight: 360,
    fitMode: 'zoom',
    zoomAmount: 2,
    strength: 2.5,
    lensDiameter: 160,
  });
  assert.equal(zoomed.visible, true);
  assert.ok(Math.abs(zoomed.sw - center.sw / 2) < 0.2);
});

test('Lite uses no CNN files and limits added pixels without reducing native resolution', () => {
  for (const tier of ['mid', 'high'] as const) assert.deepEqual(getAnime4KShaderFiles('lite', tier), []);
  assert.deepEqual(liteOutputSize(640, 360, 4096), { w: 1280, h: 720 });
  assert.deepEqual(liteOutputSize(1280, 720, 4096), { w: 1920, h: 1080 });
  assert.deepEqual(liteOutputSize(720, 1280, 4096), { w: 1080, h: 1920 });
  assert.deepEqual(liteOutputSize(3840, 2160, 4096), { w: 3840, h: 2160 });
  assert.deepEqual(liteOutputSize(1600, 400, 2048), { w: 2048, h: 512 });
  const prefs = createDefaultPreferences();
  prefs.video.anime4kMode = 'lite';
  const restored = parsePlayerProfileBackup(exportPlayerProfileBackup(prefs, {}));
  assert.ok(restored.ok);
  if (restored.ok) assert.equal(restored.preferences.video.anime4kMode, 'lite');
});

test('Color & Shaders keeps the original playback geometry and luminance', () => {
  for (const viewportWidth of [390, 768, 1440]) {
    for (const reducedMotion of [true, false]) {
      const opts = { viewportWidth, reducedMotion, isIdle: false, isMiniPlayer: false };
      assert.deepEqual(computePlayerStageLayout('video', opts), computePlayerStageLayout(null, opts));
      assert.ok(computePlayerStageLayout('audio', opts).dimOpacity > 0);
    }
  }
});

test('anime4kChain maps all 6 real shader modes distinctly and parses real upstream GLSL files', () => {
  const modes = ['A', 'B', 'C', 'A+A', 'B+B', 'C+A'] as const;
  const serialized = new Set<string>();
  for (const m of modes) {
    const files = getAnime4KShaderFiles(m, 'mid');
    assert.ok(files.length >= 2, `Mode ${m} must chain real GLSL files`);
    serialized.add(files.join('|'));

    // Verify every referenced shader exists in public/vendor/anime4k and compiles through parser+planner
    const allPasses = files.flatMap((f) => {
      const fullPath = path.resolve(process.cwd(), 'public/vendor/anime4k', f);
      assert.ok(fs.existsSync(fullPath), `Missing shader asset: ${f}`);
      const text = fs.readFileSync(fullPath, 'utf8');
      return parseHookPasses(text);
    });
    const mainPasses = allPasses.filter((p) => p.hook === HOOK_MAIN);
    const plan = planChain(mainPasses, 640, 360, 2);
    const pooled = poolTextures(plan);
    assert.ok(plan.steps.length > 0, `Mode ${m} must produce shader steps`);
    assert.ok(pooled.slots.length > 1, `Mode ${m} must allocate pooled textures`);
    assert.equal(plan.sizes[plan.final].w, 1280);
    assert.equal(plan.sizes[plan.final].h, 720);
    const frag = buildFragmentSource(plan.steps[0].pass, HOOK_MAIN);
    assert.ok(frag.includes('#version 300 es') && frag.includes('void main()'));
  }
  assert.equal(serialized.size, modes.length, 'Every Anime4K mode must have a distinct shader chain');
});

test('picture controls use signed warmth, real gamma, and the same preview filter order', () => {
  const neutral = BUILT_IN_VISUAL_PRESETS.find(p => p.id === 'neutral')!.color;
  assert.equal(buildVideoColorFilterCss(neutral), 'none');
  assert.equal(warmthGain(-30), -0.3);
  assert.equal(warmthGain(30), 0.3);
  assert.equal(buildVideoColorFilterCss({ ...neutral, warmth: -20 }), 'url(#hp-video-gamma)');
  const look = { ...neutral, contrast: 1.21, gamma: 1.03, saturation: 1.45, hue: 30 };
  assert.equal(buildVideoColorFilterCss(look, { transferId: 'preview' }),
    'contrast(1.21) url(#preview) saturate(1.45) hue-rotate(30deg)');
  assert.equal(buildVideoColorFilterCss(look, { bypass: true }), 'none');
  const old = { ...neutral, preset: 'anime-4k', brightness: 1.02, contrast: 1.11, saturation: 1.22, gamma: 1.06 };
  assert.equal(migrateAnimeLook(old, 'lite', 'mid').color.saturation, 1.42);
  assert.equal(migrateAnimeLook({ ...old, warmth: 3 }, 'lite', 'mid').color.saturation, 1.22);
});

test('mobile GPU budget counts pooled targets, native source and preserved output', () => {
  const fullHD = { w: 1920, h: 1080 };
  const uhd = { w: 3840, h: 2160 };
  assert.equal(shaderBufferBytes([fullHD], fullHD, true), 1920 * 1080 * 12);
  assert.ok(shaderBufferBytes([fullHD, fullHD, uhd], uhd, true) > 96 * 1024 * 1024);
  assert.equal(usesMobileAppleGpu('MacIntel', 5, 'Safari'), true);
  assert.equal(usesMobileAppleGpu('MacIntel', 0, 'Safari'), false);
  assert.equal(usesMobileAppleGpu('iPad', 1, 'iPad Safari'), true);
});

test('colorPresetLogic computes true nonlinear midtone gamma and handles custom preset CRUD + fallback', () => {
  // Neutral gamma=1 is identity
  assert.equal(applyNonlinearGammaChannel(0.5, 1.0), 0.5);
  // Black (0) and White (1) stay anchored while midtone (0.5) lifts at gamma > 1 and deepens at gamma < 1
  assert.equal(applyNonlinearGammaChannel(0, 1.6), 0);
  assert.equal(applyNonlinearGammaChannel(1, 1.6), 1);
  assert.ok(applyNonlinearGammaChannel(0.5, 1.6) > 0.62);
  assert.ok(applyNonlinearGammaChannel(0.5, 0.6) < 0.35);

  const a4k = BUILT_IN_VISUAL_PRESETS.find((p) => p.id === 'anime-4k')!;
  assert.ok(!('shaderMode' in a4k));
  const crisp = BUILT_IN_VISUAL_PRESETS.find((p) => p.id === 'crisp-anime')!;
  const vivid = BUILT_IN_VISUAL_PRESETS.find((p) => p.id === 'vivid-pop')!;
  for (const key of ['brightness', 'contrast', 'saturation', 'gamma', 'warmth', 'hue'] as const) {
    assert.ok(Math.abs(a4k.color[key] - (crisp.color[key] + vivid.color[key]) / 2) < 0.00501);
  }
  const old = { preset: 'anime-4k', brightness: 1.01, contrast: 1.06, saturation: 1.12, gamma: 1.04, warmth: 0, hue: 0 };
  const migrated = migrateAnimeLook(old, 'A', 'mid');
  assert.deepEqual(migrated, { color: { preset: 'anime-4k', ...a4k.color }, anime4kMode: 'off' });
  assert.equal(migrateAnimeLook(migrated.color, 'A', 'mid').anime4kMode, 'A');
  assert.equal(migrateAnimeLook(old, 'B', 'mid').anime4kMode, 'B');
  assert.equal(migrateAnimeLook(old, 'A', 'high').anime4kMode, 'A');

  // Custom preset CRUD
  const created = createCustomVisualPreset({
    name: 'My Night Anime',
    shaderMode: 'B+B',
    shaderQuality: 'mid',
    color: { brightness: 0.95, contrast: 1.08, saturation: 1.1, gamma: 1.2, warmth: 6, hue: 0 },
  });
  assert.equal(created.schemaVersion, 2);
  let list = [created];
  list = renameCustomPresetList(list, created.id, 'Late Night Look');
  assert.equal(list[0].name, 'Late Night Look');
  list = updateCustomPresetList(list, created.id, {
    shaderMode: 'C+A',
    shaderQuality: 'high',
    color: { brightness: 1.02, contrast: 1.12, saturation: 1.15, gamma: 1.1, warmth: -2, hue: 4 },
  });
  assert.equal(list[0].shaderMode, 'C+A');

  // Unsupported WebGL2 fallback applies supported color values and reports unavailable shader clearly
  const fallback = resolveCustomPresetApplication(list[0], false);
  assert.equal(fallback.shaderMode, 'off');
  assert.equal(fallback.color.gamma, 1.1);
  assert.ok(fallback.unavailableNotice?.includes('C+A'));

  list = deleteCustomPresetList(list, created.id);
  assert.equal(list.length, 0);
});

test('playbackRateLogic enforces honest 4x cap on MoviPlayer and 5x on native', () => {
  assert.equal(getEngineMaxPlaybackRate('movi'), 4);
  assert.equal(getEngineMaxPlaybackRate('native'), 5);

  assert.deepEqual(resolvePlaybackRate(5, 'movi'), { appliedRate: 4, maxRate: 4, capped: true });
  assert.deepEqual(resolvePlaybackRate(5, 'native'), { appliedRate: 5, maxRate: 5, capped: false });
  assert.equal(stepPlaybackRate(2, 'up', 'native'), 2.5);
  assert.equal(stepPlaybackRate(4, 'up', 'movi'), 4);
  assert.equal(computeHoldBoostRate(200, 'movi', true).rate, 4);
  assert.equal(computeHoldBoostRate(200, 'native', true).rate, 5);
});

test('gestureLogic locks one gesture per sequence, cancels seek safely, and restores pre-hold speed', () => {
  const settings = createDefaultGestureSettings();
  const base = startGestureSequence({
    pointerId: 1,
    clientX: 200,
    clientY: 300,
    stageLeft: 0,
    stageWidth: 800,
    stageHeight: 600,
    currentTimeSec: 50,
    durationSec: 300,
    brightness: 1,
    volume: 0.7,
    playbackRate: 1.25,
    engine: 'native',
  });

  // Horizontal drag locks to seek and cancels hold timer
  const seeking = advanceGestureMove(base, {
    clientX: 280,
    clientY: 302,
    settings,
    startBrightness: 1,
    startVolume: 0.7,
    startTimeSec: 50,
    canControlVolume: true,
  });
  assert.equal(seeking.lockedKind, 'seek');
  assert.equal(seeking.holdCancelledByMotion, true);
  assert.ok((seeking.previewSeekSec ?? 0) > 50);

  // Canceled seek must NOT commit!
  const canceled = finishGestureSequence(seeking, false);
  assert.equal(canceled.commitSeekSec, null);
  const committed = finishGestureSequence(seeking, true);
  assert.equal(committed.commitSeekSec, seeking.previewSeekSec);

  // Hold-to-speed + drag-up restores exact pre-hold rate 1.25 on release or cancel
  const holding = activateHoldSpeedGesture(base, settings, 300, 1.25);
  assert.equal(holding.lockedKind, 'hold-speed');
  assert.equal(holding.currentValue, 2);
  const draggedUp = advanceGestureMove(holding, {
    clientX: 200,
    clientY: 160,
    settings,
    startBrightness: 1,
    startVolume: 0.7,
    startTimeSec: 50,
    canControlVolume: true,
  });
  assert.ok(draggedUp.currentValue >= 3);
  assert.equal(finishGestureSequence(draggedUp, false).restoreRate, 1.25);

  // Independent gesture toggle disabled prevents activation
  const disabledLeft = { ...settings, leftBrightnessDrag: false };
  const noBright = advanceGestureMove(base, {
    clientX: 200,
    clientY: 220,
    settings: disabledLeft,
    startBrightness: 1,
    startVolume: 0.7,
    startTimeSec: 50,
    canControlVolume: true,
  });
  assert.equal(noBright.lockedKind, 'none');
});

test('lockLogic enforces two-tap unlock with clean expiry reset', () => {
  let state = createUnlockedState();
  // Tap 1 -> locked
  state = activateLockControl(state, 1000).nextState;
  assert.equal(state.phase, 'locked');

  // First tap while locked -> confirm-unlock
  const firstUnlockTap = activateLockControl(state, 2000);
  assert.equal(firstUnlockTap.unlocked, false);
  assert.equal(firstUnlockTap.nextState.phase, 'confirm-unlock');

  // Expiry without second tap resets cleanly to locked
  const expired = expireUnlockConfirmation(
    firstUnlockTap.nextState,
    2000 + UNLOCK_CONFIRM_WINDOW_MS + 10
  );
  assert.equal(expired.phase, 'locked');

  // Second tap within window unlocks
  const tapA = activateLockControl(expired, 6000);
  const tapB = activateLockControl(tapA.nextState, 6800);
  assert.equal(tapB.unlocked, true);
  assert.equal(tapB.nextState.phase, 'unlocked');
});

test('folderLogic sorts Ep 2 before Ep 10 naturally and matches reimported files conservatively', () => {
  const mkFile = (name: string, size: number) =>
    ({ name, size, lastModified: 1000 } as unknown as File);

  const sorted = buildSortedEpisodeQueue([
    { file: mkFile('[Sub] Show - 10.mkv', 1000), relativePath: 'Show/[Sub] Show - 10.mkv' },
    { file: mkFile('[Sub] Show - 02.mkv', 2000), relativePath: 'Show/[Sub] Show - 02.mkv' },
    { file: mkFile('[Sub] Show - 01.mkv', 1500), relativePath: 'Show/[Sub] Show - 01.mkv' },
    { file: mkFile('notes.txt', 100), relativePath: 'Show/notes.txt' },
  ]);
  assert.equal(sorted.length, 3);
  assert.deepEqual(
    sorted.map((s) => s.episode),
    [1, 2, 10]
  );

  // Same name but DIFFERENT size must NOT match!
  const prevMeta = [
    {
      relativePath: 'Show/ep01.mkv',
      fileName: 'ep01.mkv',
      fileSize: 50_000_000,
      lastModified: 100,
      displayLabel: 'Ep 1',
      episodeBadge: 'Ep 1',
    },
  ];
  assert.equal(
    matchReimportedFileConservatively(
      { fileName: 'ep01.mkv', relativePath: 'Show/ep01.mkv', fileSize: 12_345 },
      prevMeta
    ),
    null
  );
  assert.ok(
    matchReimportedFileConservatively(
      { fileName: 'ep01.mkv', relativePath: 'Show/ep01.mkv', fileSize: 50_000_000 },
      prevMeta
    ) !== null
  );
});

test('chapterLogic extracts confident OP/ED cues and omits ambiguous or unlabeled chapters', () => {
  const cues = extractConfidentSkipCues(
    [
      { title: 'Prologue', start: 0, end: 60 },
      { title: '01. Opening', start: 60, end: 150 },
      { title: 'Part A', start: 150, end: 1200 },
      { title: 'ED', start: 1200, end: 1290 },
      { title: 'Preview', start: 1290, end: 1320 },
    ],
    1320
  );
  assert.equal(cues.length, 2);
  assert.equal(cues[0].kind, 'intro');
  assert.equal(cues[0].label, 'Skip Intro');
  assert.equal(cues[1].kind, 'outro');
  assert.equal(cues[1].label, 'Skip Outro');

  assert.equal(findActiveSkipCue(cues, 90)?.kind, 'intro');
  assert.equal(findActiveSkipCue(cues, 400), null);

  // Unlabeled chapters produce zero cues
  const none = extractConfidentSkipCues(
    [
      { title: 'Chapter 1', start: 0, end: 90 },
      { title: 'Chapter 2', start: 90, end: 600 },
    ],
    600
  );
  assert.equal(none.length, 0);
});

test('audioVisualizerLogic distinguishes silence from high-energy musical spectrum', () => {
  const silence = new Uint8Array(64).fill(0);
  const quiet = analyzeFrequencySpectrum(silence, 16);
  assert.equal(quiet.isHighEnergy, false);
  assert.equal(quiet.energy, 0);

  const music = new Uint8Array(64).fill(140);
  const active = analyzeFrequencySpectrum(music, 16);
  assert.equal(active.isHighEnergy, true);
  assert.equal(active.bars.length, 16);
  assert.ok(active.energy > 0.4);
});

test('recentlyWatchedLogic selects the last 5 videos most-recent first and prunes older thumbnails', () => {
  const resumeMap: Record<string, ResumeRecord> = {};
  for (let i = 1; i <= 7; i++) {
    resumeMap[`id_${i}`] = {
      fileId: `id_${i}`,
      fileName: `[Sub] Test Anime - 0${i} (1080p).mkv`,
      fileSize: 1000 * i,
      positionSec: 120 * i,
      durationSec: 1440,
      completed: false,
      updatedAt: 10_000 + i * 1000,
      thumbnailDataUrl: `data:image/jpeg;base64,thumb${i}`,
    };
  }

  const recent = selectRecentlyWatched(resumeMap, 5);
  assert.equal(recent.length, 5);
  assert.deepEqual(
    recent.map((r) => r.record.fileId),
    ['id_7', 'id_6', 'id_5', 'id_4', 'id_3']
  );
  assert.equal(recent[0].title, 'Test Anime');
  assert.equal(recent[0].subtitle, 'Episode 7');
  assert.ok(recent[0].progressPct > 50);

  const pruned = pruneResumeThumbnails(resumeMap, 5);
  assert.equal(pruned.id_7.thumbnailDataUrl, 'data:image/jpeg;base64,thumb7');
  assert.equal(pruned.id_3.thumbnailDataUrl, 'data:image/jpeg;base64,thumb3');
  assert.equal(pruned.id_2.thumbnailDataUrl, undefined);
  assert.equal(pruned.id_1.thumbnailDataUrl, undefined);
  // Resume position for older items stays intact
  assert.equal(pruned.id_1.positionSec, 120);
});

test('introDetectorLogic detects black-frame cuts and audio drops, suggests +90s, and respects dismiss', () => {
  // Luminance helper sanity check
  const brightRgba = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255]);
  const blackRgba = new Uint8ClampedArray([4, 4, 4, 255, 4, 4, 4, 255]);
  assert.ok(computeMeanFrameLuma(brightRgba) > 190);
  assert.ok(computeMeanFrameLuma(blackRgba) < 10);

  // Audio RMS helper sanity check (128 = silence, 200 = loud tone)
  const silenceBytes = new Uint8Array(64).fill(128);
  const loudBytes = new Uint8Array(64).fill(200);
  assert.equal(computeTimeDomainRms(silenceBytes), 0);
  assert.ok(computeTimeDomainRms(loudBytes) > 0.5);

  // Bright frame + loud audio -> sudden black frame + silence cut at 3.0s
  let det = createIntroDetectorState();
  det = evaluateIntroTransitionSample(det, {
    timeSec: 1.5,
    durationSec: 200,
    meanLuma: 140,
    audioRms: 0.25,
  });
  assert.equal(det.activeSuggestion, null);

  det = evaluateIntroTransitionSample(det, {
    timeSec: 3.0,
    durationSec: 200,
    meanLuma: 5,
    audioRms: 0.002,
  });
  assert.ok(det.activeSuggestion !== null);
  assert.equal(det.activeSuggestion.reason, 'combined');
  assert.equal(det.activeSuggestion.skipDeltaSec, AUTO_SKIP_DELTA_SEC);
  assert.equal(det.activeSuggestion.targetSec, 93);

  // Audio-only drop also triggers independently on a fresh detector
  let audioDet = createIntroDetectorState();
  audioDet = evaluateIntroTransitionSample(audioDet, {
    timeSec: 2.0,
    durationSec: 200,
    meanLuma: 120,
    audioRms: 0.2,
  });
  audioDet = evaluateIntroTransitionSample(audioDet, {
    timeSec: 2.5,
    durationSec: 200,
    meanLuma: 118,
    audioRms: 0.005,
  });
  assert.equal(audioDet.activeSuggestion?.reason, 'audio-drop');

  // Dismissing suppresses subsequent suggestions for the session
  const dismissed = dismissIntroSuggestion(det);
  assert.equal(dismissed.activeSuggestion, null);
  const afterDismiss = evaluateIntroTransitionSample(dismissed, {
    timeSec: 40,
    durationSec: 200,
    meanLuma: 150,
    audioRms: 0.3,
  });
  const afterDismissCut = evaluateIntroTransitionSample(afterDismiss, {
    timeSec: 41,
    durationSec: 200,
    meanLuma: 2,
    audioRms: 0.0,
  });
  assert.equal(afterDismissCut.activeSuggestion, null);
});

test('bookmarkLogic upserts chronologically, deduplicates within 1s, renames, deletes, and flattens', () => {
  let map = {};
  const r1 = upsertBookmarkForFile(map, {
    fileId: 'fileA',
    fileName: 'ep01.mkv',
    timeSec: 95.5,
    label: 'Boss fight',
    now: 1000,
  });
  map = r1.nextMap;
  const r2 = upsertBookmarkForFile(map, {
    fileId: 'fileA',
    fileName: 'ep01.mkv',
    timeSec: 12.2,
    label: '',
    now: 2000,
  });
  map = r2.nextMap;

  // Sorted chronologically (12.2s before 95.5s) and default label generated
  const list = (map as Record<string, typeof r1.bookmark[]>).fileA;
  assert.equal(list.length, 2);
  assert.equal(list[0].timeSec, 12.2);
  assert.equal(list[0].label, 'Moment at 0:12');
  assert.equal(list[1].timeSec, 95.5);

  // Upsert within 1.0s updates in place rather than duplicating
  const r3 = upsertBookmarkForFile(map, {
    fileId: 'fileA',
    fileName: 'ep01.mkv',
    timeSec: 95.9,
    label: 'Epic boss fight',
    now: 3000,
  });
  assert.equal(r3.updatedExisting, true);
  map = r3.nextMap;
  assert.equal((map as Record<string, typeof r1.bookmark[]>).fileA.length, 2);
  assert.equal((map as Record<string, typeof r1.bookmark[]>).fileA[1].label, 'Epic boss fight');

  // Rename & cross-file flatten & delete
  map = renameBookmarkInMap(map, 'fileA', r2.bookmark.id, 'Opening scene');
  assert.equal((map as Record<string, typeof r1.bookmark[]>).fileA[0].label, 'Opening scene');

  const r4 = upsertBookmarkForFile(map, {
    fileId: 'fileB',
    fileName: 'ep02.mkv',
    timeSec: 30,
    label: 'Cliffhanger',
    now: 4000,
  });
  map = r4.nextMap;
  const flattened = getAllBookmarksFlattened(map);
  assert.equal(flattened.length, 3);
  assert.equal(flattened[0].id, r4.bookmark.id); // Most recently created first

  map = deleteBookmarkFromMap(map, 'fileB', r4.bookmark.id);
  assert.equal(getAllBookmarksFlattened(map).length, 2);
});

test('applyShortcutRebind supports swapping conflicting bindings and clearing conflicts cleanly', () => {
  const defaults = createDefaultShortcuts();
  assert.equal(defaults.addBookmark, 'KeyB');

  // Rebind addBookmark to KeyM (currently bound to mute) with swap
  const swapped = applyShortcutRebind(defaults, 'addBookmark', 'KeyM', 'swap');
  assert.equal(swapped.addBookmark, 'KeyM');
  assert.equal(swapped.mute, 'KeyB');

  // Rebind addBookmark to KeyF (currently fullscreen) with clear-conflicts
  const cleared = applyShortcutRebind(defaults, 'addBookmark', 'KeyF', 'clear-conflicts');
  assert.equal(cleared.addBookmark, 'KeyF');
  assert.equal(cleared.fullscreen, '');
});

test('shortcutOverlayLogic tokenizes keycap combos and coalesces rapid repeated triggers', () => {
  assert.deepEqual(parseBindingKeycaps('Shift+KeyF'), ['Shift', 'F']);
  assert.deepEqual(parseBindingKeycaps('Ctrl+Alt+ArrowRight'), ['Ctrl', 'Alt', '→']);
  assert.deepEqual(parseBindingKeycaps('Space'), ['Space']);
  assert.deepEqual(parseBindingKeycaps('BracketRight'), [']']);
  assert.deepEqual(parseBindingKeycaps(''), []);

  // First trigger
  const t1 = createShortcutToastPayload({
    actionId: 'seekForwardShort',
    binding: 'ArrowRight',
    detail: '+5s · 0:15',
    previous: null,
    now: 1000,
  });
  assert.equal(t1.label, 'Seek forward 5s');
  assert.equal(t1.category, 'Navigation');
  assert.deepEqual(t1.keycaps, ['→']);
  assert.equal(t1.repeatCount, 1);
  assert.equal(t1.sequence, 1);

  // Rapid repeat within window increments repeatCount
  const t2 = createShortcutToastPayload({
    actionId: 'seekForwardShort',
    binding: 'ArrowRight',
    detail: '+5s · 0:20',
    previous: t1,
    now: 1300,
  });
  assert.equal(t2.repeatCount, 2);
  assert.equal(t2.sequence, 2);

  // Repeat AFTER window resets repeatCount back to 1
  const t3 = createShortcutToastPayload({
    actionId: 'seekForwardShort',
    binding: 'ArrowRight',
    detail: '+5s · 0:25',
    previous: t2,
    now: 1300 + SHORTCUT_REPEAT_WINDOW_MS + 100,
  });
  assert.equal(t3.repeatCount, 1);

  // Different remapped action resolves authoritative label + custom keycaps
  const t4 = createShortcutToastPayload({
    actionId: 'mute',
    binding: 'Shift+KeyM',
    detail: 'Muted',
    previous: t3,
    now: 2600,
  });
  assert.equal(t4.label, 'Mute / Unmute');
  assert.deepEqual(t4.keycaps, ['Shift', 'M']);
  assert.equal(t4.repeatCount, 1);
});

test('chapterLogic normalizes chapters, links Skip Intro/Outro cues, and finds active chapter', () => {
  const raw = [
    { title: 'Part A', start: 95, end: 0 },
    { title: 'Opening', start: 5, end: 95 },
    { title: '', start: 0, end: 5 },
    { title: 'Ending', start: 200, end: 290 },
  ];
  const cues = extractConfidentSkipCues(raw, 300);
  const normalized = normalizeChaptersForDisplay(raw, 300, cues);

  assert.equal(normalized.length, 4);
  assert.equal(normalized[0].title, 'Chapter 1');
  assert.equal(normalized[0].start, 0);
  assert.equal(normalized[0].end, 5);
  assert.equal(normalized[0].skipKind, null);

  assert.equal(normalized[1].title, 'Opening');
  assert.equal(normalized[1].skipKind, 'intro');
  assert.equal(normalized[1].skipCue?.end, 95);

  // Missing end time falls back cleanly to next chapter start (200)
  assert.equal(normalized[2].title, 'Part A');
  assert.equal(normalized[2].start, 95);
  assert.equal(normalized[2].end, 200);
  assert.equal(normalized[2].duration, 105);

  assert.equal(normalized[3].title, 'Ending');
  assert.equal(normalized[3].skipKind, 'outro');
  assert.equal(normalized[3].skipCue?.end, 290);

  // Active chapter + progress ratio
  const active = findActiveChapter(normalized, 50);
  assert.equal(active?.title, 'Opening');
  assert.equal(getChapterProgressRatio(active!, 50), 0.5);
  assert.equal(findActiveChapter(normalized, 295)?.title, 'Ending');
  assert.equal(findActiveChapter([], 10), null);
});

test('seekThumbnailLogic quantizes timestamps, preserves aspect ratios, clamps card edges, and evicts LRU', () => {
  assert.equal(computeThumbnailBucketStep(45), 1);
  assert.equal(computeThumbnailBucketStep(180), 2);
  assert.equal(computeThumbnailBucketStep(1400), 4);
  assert.equal(computeThumbnailBucketStep(5400), 8);

  assert.equal(quantizeThumbnailTime(12.3, 40), 12);
  assert.equal(quantizeThumbnailTime(39.99, 40), 39.92);
  assert.equal(quantizeThumbnailTime(-5, 40), 0);

  // Aspect ratio sizing
  assert.deepEqual(computeThumbnailDimensions(1920, 1080), { width: 192, height: 108 });
  assert.deepEqual(computeThumbnailDimensions(640, 480), { width: 150, height: 112 });
  assert.deepEqual(computeThumbnailDimensions(1080, 1920), { width: 88, height: 112 });

  // Edge clamping keeps preview card inside track while caret tracks cursor
  const leftEdge = computePreviewCardPosition(2, 1000, 204, 4);
  assert.equal(leftEdge.leftPx, 106); // halfCard(102) + padding(4)
  assert.ok(leftEdge.caretOffsetPx < 0);

  const mid = computePreviewCardPosition(50, 1000, 204, 4);
  assert.equal(mid.leftPx, 500);
  assert.equal(mid.caretOffsetPx, 0);

  const rightEdge = computePreviewCardPosition(99, 1000, 204, 4);
  assert.equal(rightEdge.leftPx, 894);
  assert.ok(rightEdge.caretOffsetPx > 0);

  // Cache lookup + LRU eviction
  const cache = new Map<number, string>([
    [4, 'data:image/jpeg;base64,a'],
    [12, 'data:image/jpeg;base64,b'],
    [20, 'data:image/jpeg;base64,c'],
  ]);
  const exact = findNearestCachedThumbnail(cache, 12, 8);
  assert.equal(exact?.exact, true);
  assert.equal(exact?.dataUrl, 'data:image/jpeg;base64,b');

  const near = findNearestCachedThumbnail(cache, 14, 4);
  assert.equal(near?.exact, false);
  assert.equal(near?.bucketSec, 12);

  assert.equal(findNearestCachedThumbnail(cache, 100, 4), null);

  evictLruEntries(cache, 2);
  assert.equal(cache.size, 2);
  assert.equal(cache.has(4), false);
  assert.equal(cache.has(20), true);
});

test('mediaLinkLogic parses HTTP/HLS/DASH streams, magnet URIs, torrent bridge URLs, and bencoded .torrent files', async () => {
  // Direct HTTP, HLS, and DASH
  const direct = parseMediaLinkInput('https://cdn.example.com/anime/Episode%2001.mkv');
  assert.equal(direct.kind, 'http-media');
  if (direct.kind === 'http-media') {
    assert.equal(direct.protocol, 'direct');
    assert.equal(direct.displayName, 'Episode 01.mkv');
    assert.ok(direct.fileId.startsWith('url:'));
  }

  const hls = parseMediaLinkInput('https://stream.example.com/live/master.m3u8?token=abc');
  assert.equal(hls.kind, 'http-media');
  if (hls.kind === 'http-media') {
    assert.equal(hls.protocol, 'hls');
  }

  const dash = parseMediaLinkInput('https://stream.example.com/vod/manifest.mpd');
  assert.equal(dash.kind, 'http-media');
  if (dash.kind === 'http-media') {
    assert.equal(dash.protocol, 'dash');
  }

  // Magnet link with dn, trackers, and HTTP WebSeed
  const hash = '0123456789abcdef0123456789abcdef01234567';
  const magnet = parseMediaLinkInput(
    `magnet:?xt=urn:btih:${hash}&dn=Frieren_01.mkv&tr=udp%3A%2F%2Ftracker.example.org%3A6969&tr=https%3A%2F%2Ftracker2.example.org%2Fannounce&ws=https%3A%2F%2Fmirror.example.org%2FFrieren_01.mkv`
  );
  assert.equal(magnet.kind, 'magnet');
  if (magnet.kind === 'magnet') {
    assert.equal(magnet.infoHash, hash);
    assert.equal(magnet.displayName, 'Frieren_01.mkv');
    assert.equal(magnet.trackers.length, 2);
    assert.deepEqual(magnet.webSeeds, ['https://mirror.example.org/Frieren_01.mkv']);
    assert.equal(magnet.fileId, `magnet:${hash}`);
  }

  // Invalid inputs rejected cleanly
  assert.equal(parseMediaLinkInput('').kind, 'invalid');
  assert.equal(parseMediaLinkInput('ftp://example.com/video.mp4').kind, 'invalid');
  assert.equal(parseMediaLinkInput('magnet:?dn=MissingHash').kind, 'invalid');

  // Torrent HTTP stream bridge resolution
  const bridged = resolveTorrentBridgeUrl(
    'http://127.0.0.1:8090/stream?link={magnet}&index={index}&play',
    `magnet:?xt=urn:btih:${hash}`,
    2
  );
  assert.equal(
    bridged,
    `http://127.0.0.1:8090/stream?link=${encodeURIComponent(`magnet:?xt=urn:btih:${hash}`)}&index=2&play`
  );
  const hashBridged = resolveTorrentBridgeUrl('https://bridge.local/v1/{hash}/{index}', `magnet:?xt=urn:btih:${hash}`, 1);
  assert.equal(hashBridged, `https://bridge.local/v1/${hash}/1`);
  assert.equal(resolveTorrentBridgeUrl('javascript:alert(1)', hash), null);

  // Pure-TS bencoded .torrent parser + WebCrypto SHA-1 infohash
  const bStr = (s: string) => `${Buffer.byteLength(s, 'utf8')}:${s}`;
  const torrentRaw =
    'd' +
    bStr('announce') +
    bStr('https://tracker.example.org/announce') +
    bStr('info') +
    'd' +
    bStr('files') +
    'l' +
    'd' +
    bStr('length') +
    'i734003200e' +
    bStr('path') +
    'l' +
    bStr('Episode 01.mkv') +
    'e' +
    'e' +
    'd' +
    bStr('length') +
    'i1024e' +
    bStr('path') +
    'l' +
    bStr('README.txt') +
    'e' +
    'e' +
    'e' +
    bStr('name') +
    bStr('Sample Anime Pack') +
    'e' +
    bStr('url-list') +
    bStr('https://webseed.example.org/sample/') +
    'e';

  const parsedTorrent = await parseTorrentBytes(new TextEncoder().encode(torrentRaw), 'fallback.torrent');
  assert.equal(parsedTorrent.name, 'Sample Anime Pack');
  assert.ok(parsedTorrent.infoHash && /^[a-f0-9]{40}$/.test(parsedTorrent.infoHash));
  assert.equal(parsedTorrent.totalSizeBytes, 734004224);
  assert.equal(parsedTorrent.files.length, 2);
  assert.equal(parsedTorrent.files[0].path, 'Episode 01.mkv');
  assert.equal(parsedTorrent.files[0].isVideo, true);
  assert.equal(parsedTorrent.files[1].path, 'README.txt');
  assert.equal(parsedTorrent.files[1].isVideo, false);
  assert.deepEqual(parsedTorrent.trackers, ['https://tracker.example.org/announce']);
  assert.deepEqual(parsedTorrent.webSeeds, ['https://webseed.example.org/sample/']);
  assert.ok(parsedTorrent.magnetUri?.startsWith(`magnet:?xt=urn:btih:${parsedTorrent.infoHash}`));
});

test('folderLogic builds naturally sorted temporary drop playlists, skips non-videos, deduplicates appends, and removes items cleanly', () => {
  const mkFile = (name: string, size: number, lastModified = 1000) =>
    ({ name, size, lastModified } as unknown as File);

  const dropRes = buildTemporaryDropPlaylist([
    mkFile('[Subs] Frieren - 10.mkv', 500_000),
    mkFile('[Subs] Frieren - 02.mkv', 450_000),
    mkFile('cover.jpg', 12_000),
    mkFile('[Subs] Frieren - 01.mkv', 400_000),
  ]);

  assert.equal(dropRes.items.length, 3);
  assert.equal(dropRes.addedCount, 3);
  assert.equal(dropRes.skippedCount, 1);
  assert.equal(dropRes.torrentFiles.length, 0);
  assert.deepEqual(
    dropRes.items.map((it) => it.episode),
    [1, 2, 10]
  );
  assert.ok(dropRes.label.includes('Frieren') && dropRes.label.includes('Temporary Playlist'));

  // Appending one duplicate + one new episode deduplicates cleanly
  const appended = buildTemporaryDropPlaylist(
    [mkFile('[Subs] Frieren - 02.mkv', 450_000), mkFile('[Subs] Frieren - 03.mkv', 460_000)],
    dropRes.items
  );
  assert.equal(appended.items.length, 4);
  assert.equal(appended.addedCount, 1);
  assert.deepEqual(
    appended.items.map((it) => it.episode),
    [1, 2, 3, 10]
  );

  // Removing item before active shifts currentIndex down cleanly
  const remBefore = removeEpisodeFromQueue(appended.items, 0, 2);
  assert.equal(remBefore.nextQueue.length, 3);
  assert.equal(remBefore.nextCurrentIndex, 1);
  assert.equal(remBefore.removedActive, false);

  // Removing active item clamps index and signals removedActive
  const remActive = removeEpisodeFromQueue(appended.items, 3, 3);
  assert.equal(remActive.nextQueue.length, 3);
  assert.equal(remActive.nextCurrentIndex, 2);
  assert.equal(remActive.removedActive, true);
});

test('recentlyWatchedLogic carousel helpers wrap smoothly, select initial item, and recover index after removal', () => {
  assert.equal(stepCarouselIndex(0, 5, -1), 4);
  assert.equal(stepCarouselIndex(4, 5, 1), 0);
  assert.equal(stepCarouselIndex(2, 5, 1), 3);
  assert.equal(stepCarouselIndex(0, 0, 1), -1);

  const resumeMap: Record<string, ResumeRecord> = {};
  for (let i = 1; i <= 5; i++) {
    resumeMap[`vid_${i}`] = {
      fileId: `vid_${i}`,
      fileName: `Anime Ep 0${i}.mkv`,
      fileSize: 1000 * i,
      positionSec: 45 * i,
      durationSec: 1400,
      updatedAt: 1000 * i,
    };
  }
  const items = selectRecentlyWatched(resumeMap, 5);
  assert.equal(items.length, 5);
  assert.equal(findInitialCarouselIndex(items, 'vid_3'), 2);
  assert.equal(findInitialCarouselIndex(items, 'missing'), 0);

  // Removing slide before active shifts activeIndex down
  const afterPrev = resolveCarouselIndexAfterRemoval(items, 'vid_5', 2);
  assert.equal(afterPrev.nextItems.length, 4);
  assert.equal(afterPrev.nextIndex, 1);

  // Removing last active slide clamps cleanly to new end
  const afterEnd = resolveCarouselIndexAfterRemoval(items, 'vid_1', 4);
  assert.equal(afterEnd.nextItems.length, 4);
  assert.equal(afterEnd.nextIndex, 3);

  // Completed video with reset positionSec=0 still reports 100% progress (not 0%)
  const completedItems = selectRecentlyWatched(
    {
      done1: {
        fileId: 'done1',
        fileName: 'Completed Ep 02.mp4',
        fileSize: 999,
        positionSec: 0,
        durationSec: 1400,
        completed: true,
        updatedAt: 5000,
      },
    },
    5
  );
  assert.equal(completedItems[0].progressPct, 100);
  assert.equal(completedItems[0].progressRatio, 1);
});

test('folderLogic parses seasons and episodes via regex across nested folders and filenames and groups them into seasons', () => {
  const mkFile = (name: string, size: number) =>
    ({ name, size, lastModified: 1000 } as unknown as File);

  // Folder path regex detection
  assert.equal(parseSeasonFromFolderPath('Frieren/Season 01/01.mkv').season, 1);
  assert.equal(parseSeasonFromFolderPath('Frieren/S02/01 - New Journey.mkv').season, 2);
  assert.equal(parseSeasonFromFolderPath('Attack on Titan/4th Season Part 2/01.mkv').season, 4);
  assert.equal(parseSeasonFromFolderPath('Attack on Titan/4th Season Part 2/01.mkv').partLabel, 'Part 2');
  assert.equal(parseSeasonFromFolderPath('Show/Specials/OVA 01.mkv').isSpecialFolder, true);
  assert.equal(parseSeasonFromFolderPath('Show/Movies/Film 01.mkv').specialCategoryLabel, 'Movies');

  // Fallback nested filename regex detection
  assert.deepEqual(parseFallbackSeasonEpisodeFromFilename('1x04 - Pilot.mkv'), {
    season: 1,
    episode: 4,
    episodeTitle: 'Pilot',
  });
  assert.deepEqual(parseFallbackSeasonEpisodeFromFilename('02 - The Woods.mp4'), {
    season: null,
    episode: 2,
    episodeTitle: 'The Woods',
  });
  assert.deepEqual(parseFallbackSeasonEpisodeFromFilename('E07.mkv'), {
    season: null,
    episode: 7,
    episodeTitle: null,
  });

  // Multi-season recursive queue sorting + grouping
  const queue = buildSortedEpisodeQueue([
    { file: mkFile('OVA 01.mkv', 300), relativePath: 'Frieren/Specials/OVA 01.mkv' },
    { file: mkFile('[Subs] Frieren - 02.mkv', 220), relativePath: 'Frieren/Season 02/[Subs] Frieren - 02.mkv' },
    { file: mkFile('[Subs] Frieren - 01.mkv', 210), relativePath: 'Frieren/Season 02/[Subs] Frieren - 01.mkv' },
    { file: mkFile('02 - Journey.mkv', 120), relativePath: 'Frieren/Season 01/02 - Journey.mkv' },
    { file: mkFile('01 - Departure.mkv', 110), relativePath: 'Frieren/Season 01/01 - Departure.mkv' },
  ]);

  assert.deepEqual(
    queue.map((q) => [q.season, q.episode]),
    [
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
      [0, 1],
    ]
  );

  // Clean display label for bare-numbered files inside season folders (no duplicated "01 - Departure — S01 · Ep 1")
  assert.equal(queue[0].displayLabel, 'Departure');
  assert.equal(queue[1].displayLabel, 'Journey');

  const grouped = groupEpisodesBySeason(queue);
  assert.equal(grouped.hasSeasonGroups, true);
  assert.equal(grouped.seasonCount, 2);
  assert.equal(formatSeasonQueueSummary(grouped, queue.length), '5 videos · 2 seasons · 1 special');
  assert.deepEqual(
    grouped.groups.map((g) => [g.label, g.items.length]),
    [
      ['Season 1', 2],
      ['Season 2', 2],
      ['Specials', 1],
    ]
  );
  // Global queue indices stay synchronized across season boundaries
  assert.equal(grouped.groups[1].items[0].queueIndex, 2);
  assert.equal(grouped.groups[2].items[0].queueIndex, 4);

  // Flat single-folder drop without season markers stays cleanly ungrouped
  const flatQueue = buildSortedEpisodeQueue([
    { file: mkFile('[Subs] Frieren - 01.mp4', 100), relativePath: '[Subs] Frieren - 01.mp4' },
    { file: mkFile('[Subs] Frieren - 02.mp4', 100), relativePath: '[Subs] Frieren - 02.mp4' },
  ]);
  const flatGrouped = groupEpisodesBySeason(flatQueue);
  assert.equal(flatGrouped.hasSeasonGroups, false);
});

test('folderStore recursively scans nested FileSystemDirectoryHandle trees and skips hidden/non-video entries', async () => {
  const mkFileHandle = (name: string, size: number) => ({
    kind: 'file' as const,
    name,
    async getFile() {
      return { name, size, lastModified: 100 } as unknown as File;
    },
  });

  const mkDirHandle = (name: string, children: unknown[]) => ({
    kind: 'directory' as const,
    name,
    async *values() {
      for (const c of children) yield c;
    },
  });

  const root = mkDirHandle('Frieren', [
    mkDirHandle('.git', [mkFileHandle('ignored.mp4', 999)]),
    mkFileHandle('poster.jpg', 50),
    mkDirHandle('Season 01', [
      mkFileHandle('01.mkv', 1000),
      mkFileHandle('subtitles.ass', 20),
    ]),
    mkDirHandle('Season 02', [
      mkDirHandle('Cour 1', [mkFileHandle('01.mp4', 1200)]),
    ]),
  ]);

  const entries = await readPlayableFilesFromDirectoryHandle(
    root as unknown as FileSystemDirectoryHandle
  );
  assert.deepEqual(
    entries.map((e) => e.relativePath),
    ['Frieren/Season 01/01.mkv', 'Frieren/Season 02/Cour 1/01.mp4']
  );
});

test('shortcutMenuLogic reflects live custom prefs.shortcuts, supports multi-token search, and groups by category', () => {
  const base = createDefaultShortcuts();
  const customized = {
    ...base,
    addBookmark: 'Shift+KeyK',
    mute: '',
  };

  const entries = buildShortcutMenuEntries(customized, {
    schoolModeEnabled: false,
    panicShortcutEnabled: true,
  });

  // Reflects live remapped binding and unbound status
  const bookmark = entries.find((e) => e.id === 'addBookmark');
  assert.equal(bookmark?.isCustomized, true);
  assert.deepEqual(bookmark?.keycaps, ['Shift', 'K']);

  const mute = entries.find((e) => e.id === 'mute');
  assert.equal(mute?.isUnbound, true);
  assert.equal(mute?.bindingLabel, 'Unbound');

  const panic = entries.find((e) => e.id === 'panic');
  assert.equal(panic?.isGated, true);

  // Search by action name
  const byAction = filterShortcutMenuEntries(entries, 'bookmark');
  assert.deepEqual(byAction.map((e) => e.id), ['addBookmark', 'prevBookmark', 'nextBookmark']);

  // Search by custom key combo
  const byKey = filterShortcutMenuEntries(entries, 'shift k');
  assert.deepEqual(byKey.map((e) => e.id), ['addBookmark']);

  // Search by status keyword
  const byStatus = filterShortcutMenuEntries(entries, 'unbound');
  assert.deepEqual(byStatus.map((e) => e.id), ['mute']);

  // Category filter + grouping omits empty categories
  const tracksOnly = filterShortcutMenuEntries(entries, '', 'Tracks & Video');
  const grouped = groupShortcutMenuEntries(tracksOnly);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].category, 'Tracks & Video');
  assert.ok(grouped[0].entries.length >= 4);
});

test('folderLogic & filenameParser handle underscore S01E01, trailing titles, special-word episode titles, and multi-root drops', () => {
  const mkFile = (name: string, size: number) =>
    ({ name, size, lastModified: 1000 } as unknown as File);

  // Underscore-delimited S01E01 parses cleanly
  const underscored = parseMediaFilename('Show_S01E01_1080p.mkv');
  assert.equal(underscored.season, 1);
  assert.equal(underscored.episode, 1);
  assert.equal(underscored.cleanedTitle, 'Show');

  // Space-separated leading episode number & release-tag cleanup
  assert.deepEqual(parseFallbackSeasonEpisodeFromFilename('03 Pilot (1080p HEVC) [DEADBEEF].mp4'), {
    season: null,
    episode: 3,
    episodeTitle: 'Pilot',
  });

  // S01E01 - Pilot + special-word titles inside Season 01 stay in Season 1 (NOT Specials!)
  const queue = buildSortedEpisodeQueue([
    { file: mkFile('01 - Ed and Al.mkv', 100), relativePath: 'FMA/Season 01/01 - Ed and Al.mkv' },
    { file: mkFile('02 - Special Delivery (1080p).mkv', 100), relativePath: 'FMA/Season 01/02 - Special Delivery (1080p).mkv' },
    { file: mkFile('S02E01 - New Dawn [720p].mkv', 100), relativePath: 'FMA/Season 02/S02E01 - New Dawn [720p].mkv' },
  ]);
  assert.equal(queue[0].season, 1);
  assert.equal(queue[0].episode, 1);
  assert.equal(queue[0].isSpecial, false);
  assert.equal(queue[0].displayLabel, 'Ed and Al');

  assert.equal(queue[1].season, 1);
  assert.equal(queue[1].episode, 2);
  assert.equal(queue[1].isSpecial, false);
  assert.equal(queue[1].displayLabel, 'Special Delivery');

  assert.equal(queue[2].season, 2);
  assert.equal(queue[2].episode, 1);
  assert.equal(queue[2].displayLabel, 'New Dawn');

  // Multi-root folder drop does not falsely label the queue after only the first folder
  const multiRootLabel = inferFolderLabel([
    { file: mkFile('01.mkv', 100), relativePath: 'Season 01/01.mkv' },
    { file: mkFile('01.mkv', 100), relativePath: 'Season 02/01.mkv' },
  ]);
  assert.equal(multiRootLabel, '2 Imported Folders');
});

test('normalizeBatteryReading clamps 0..1 levels, rounds percentages, and rejects non-finite readings', () => {
  assert.deepEqual(normalizeBatteryReading(0.644, false), { levelPct: 64, charging: false });
  assert.deepEqual(normalizeBatteryReading(0.826, true), { levelPct: 83, charging: true });
  assert.deepEqual(normalizeBatteryReading(-0.2, false), { levelPct: 0, charging: false });
  assert.deepEqual(normalizeBatteryReading(1.5, true), { levelPct: 100, charging: true });
  assert.equal(normalizeBatteryReading(Number.NaN, false), null);
  assert.equal(normalizeBatteryReading(Number.POSITIVE_INFINITY, true), null);
});

test('validateShortcutBinding accepts valid bindings and rejects navigation, lock, and browser-reserved combos', () => {
  // Valid single keys & modifier combos
  assert.equal(validateShortcutBinding('KeyF').valid, true);
  assert.equal(validateShortcutBinding('ArrowRight').valid, true);
  assert.equal(validateShortcutBinding('Shift+KeyG').valid, true);
  assert.equal(validateShortcutBinding('Ctrl+Shift+KeyK').valid, true);
  assert.equal(validateShortcutBinding('Alt+ArrowRight').valid, true);

  // Non-bindable navigation / lock / bare modifier keys
  for (const bad of ['', 'Tab', 'Shift+Tab', 'Enter', 'NumpadEnter', 'CapsLock', 'ShiftLeft']) {
    const res = validateShortcutBinding(bad);
    assert.equal(res.valid, false, `Expected "${bad}" to be rejected`);
    assert.ok(res.reason && res.reason.length > 0);
  }

  // Browser-reserved shortcuts
  for (const reserved of ['Ctrl+KeyW', 'Ctrl+KeyT', 'Meta+KeyR', 'Meta+KeyQ', 'Alt+F4', 'F5', 'F12']) {
    const res = validateShortcutBinding(reserved);
    assert.equal(res.valid, false, `Expected "${reserved}" to be rejected as browser-reserved`);
    assert.match(res.reason ?? '', /reserved/i);
  }
});

test('playbackToolsLogic handles A-B segment loop cycling, auto-swap, min-span, wrapping, and visual ranges', () => {
  assert.equal(getAbLoopPhase(EMPTY_AB_LOOP), 'off');
  assert.equal(getAbLoopWrapTarget(EMPTY_AB_LOOP, 50), null);
  assert.equal(computeAbLoopVisualRange(EMPTY_AB_LOOP, 100), null);

  // Cycle off -> point A -> point B -> cleared
  const step1 = advanceAbLoop(EMPTY_AB_LOOP, 12.5, 100);
  assert.equal(step1.action, 'set-a');
  assert.deepEqual(step1.next, { startSec: 12.5, endSec: null });
  assert.equal(getAbLoopPhase(step1.next), 'pending-b');
  assert.deepEqual(computeAbLoopVisualRange(step1.next, 100), {
    startPct: 12.5,
    endPct: null,
    widthPct: 0,
  });

  const step2 = advanceAbLoop(step1.next, 28, 100);
  assert.equal(step2.action, 'set-b');
  assert.deepEqual(step2.next, { startSec: 12.5, endSec: 28 });
  assert.equal(getAbLoopPhase(step2.next), 'active');
  assert.equal(getAbLoopWrapTarget(step2.next, 20), null);
  assert.equal(getAbLoopWrapTarget(step2.next, 27.97), 12.5);
  assert.equal(getAbLoopWrapTarget(step2.next, 29), 12.5);
  const range = computeAbLoopVisualRange(step2.next, 100);
  assert.ok(range !== null);
  assert.ok(Math.abs(range!.startPct - 12.5) < 1e-9);
  assert.ok(range!.endPct !== null && Math.abs(range!.endPct - 28) < 1e-9);
  assert.ok(Math.abs(range!.widthPct - 15.5) < 1e-9);

  const step3 = advanceAbLoop(step2.next, 20, 100);
  assert.equal(step3.action, 'cleared');
  assert.deepEqual(step3.next, EMPTY_AB_LOOP);

  // Auto-swaps when point B is chosen earlier than point A
  const swapped = setAbLoopEnd({ startSec: 40, endSec: null }, 15, 100);
  assert.deepEqual(swapped, { startSec: 15, endSec: 40 });

  // Enforces minimum span when A and B are identical
  const minSpan = setAbLoopEnd({ startSec: 10, endSec: null }, 10, 100);
  assert.equal(minSpan.startSec, 10);
  assert.equal(minSpan.endSec, 10 + MIN_AB_LOOP_SPAN_SEC);

  // Re-setting A after existing B clears stale B cleanly
  const resetA = setAbLoopStart({ startSec: 10, endSec: 20 }, 25, 100);
  assert.deepEqual(resetA, { startSec: 25, endSec: null });
});

test('playbackToolsLogic computes exact frame steps, PNG capture filenames, remaining time, and Up Next resolution', () => {
  // Exact 60fps step forward & backward
  const fwd60 = computeFrameStepTarget(10, 120, 60, 1);
  assert.equal(fwd60.effectiveFps, 60);
  assert.ok(Math.abs(fwd60.targetSec - (10 + 1 / 60)) < 1e-6);

  const backClamped = computeFrameStepTarget(0.01, 120, 24, -1);
  assert.equal(backClamped.targetSec, 0);

  // Fallback to 23.976fps when sourceFps is null or invalid
  const fallback = computeFrameStepTarget(5, 60, null, 1);
  assert.equal(fallback.effectiveFps, DEFAULT_FALLBACK_FPS);
  assert.ok(Math.abs(fallback.stepSec - 1 / DEFAULT_FALLBACK_FPS) < 1e-6);

  // Capture filename sanitization + MM-SS and HH-MM-SS formatting
  assert.equal(
    buildFrameCaptureFilename('[SubsPlease] Frieren - 01 (1080p).mkv', 754),
    'SubsPlease_Frieren_-_01_1080p_12-34.png'
  );
  assert.equal(buildFrameCaptureFilename('movie.mp4', 3661), 'movie_01-01-01.png');

  // Remaining time formatting
  assert.equal(formatRemainingTime(12, 120), '−1:48');
  assert.equal(formatRemainingTime(0, 3665), '−1:01:05');
  assert.equal(formatRemainingTime(125, 120), '−0:00');

  // Up Next resolution respects repeatVideo, active A-B loop, watch prompt, and queue bounds
  const makeTestFile = (name: string) => new File(['x'], name, { type: 'video/mp4' });
  const queue = buildSortedEpisodeQueue([
    { file: makeTestFile('Ep 01.mp4'), relativePath: 'Show/Ep 01.mp4' },
    { file: makeTestFile('Ep 02.mp4'), relativePath: 'Show/Ep 02.mp4' },
  ]);
  const next = resolveUpNextEpisode(queue, 0, {
    repeatVideo: false,
    abLoopActive: false,
    watchPromptBlocking: false,
  });
  assert.ok(next !== null);
  assert.equal(next?.nextIndex, 1);
  assert.equal(next?.item.fileName, 'Ep 02.mp4');

  assert.equal(
    resolveUpNextEpisode(queue, 0, {
      repeatVideo: true,
      abLoopActive: false,
      watchPromptBlocking: false,
    }),
    null
  );
  assert.equal(
    resolveUpNextEpisode(queue, 0, {
      repeatVideo: false,
      abLoopActive: true,
      watchPromptBlocking: false,
    }),
    null
  );
  assert.equal(
    resolveUpNextEpisode(queue, 0, {
      repeatVideo: false,
      abLoopActive: false,
      watchPromptBlocking: true,
    }),
    null
  );
  assert.equal(
    resolveUpNextEpisode(queue, 1, {
      repeatVideo: false,
      abLoopActive: false,
      watchPromptBlocking: false,
    }),
    null
  );
});

test('mergeSavedShortcuts migrates new default bindings safely without colliding with existing user custom keys', () => {
  const defaults = createDefaultShortcuts();
  // Returning user previously rebound mute -> KeyR (which is now abLoop's default)
  const migrated = mergeSavedShortcuts(defaults, {
    mute: 'KeyR',
    playPause: 'Space',
  });
  assert.equal(migrated.mute, 'KeyR');
  assert.equal(migrated.abLoop, '');
  // Non-colliding newly added shortcuts still receive their defaults
  assert.equal(migrated.frameStepForward, 'Period');
  assert.equal(migrated.frameStepBack, 'Comma');
  assert.equal(migrated.captureFrame, 'Shift+KeyS');
});

test('progressSyncLogic validates, merges by newest updatedAt, preserves thumbnails, throttles, and prunes cleanly', () => {
  // 1. Normalization rejects corrupt/incomplete records and clamps negative/overflow timestamps
  assert.equal(normalizeStoredProgressRecord(null), null);
  assert.equal(normalizeStoredProgressRecord({ fileId: '', fileName: 'ep.mp4' }), null);
  assert.equal(normalizeStoredProgressRecord({ fileId: 'f1', fileName: '   ' }), null);

  const sanitized = normalizeStoredProgressRecord({
    fileId: '  f1  ',
    fileName: 'Show_S01E01.mp4',
    fileSize: 12345.9,
    positionSec: 999,
    durationSec: 120,
    updatedAt: 1700000000000,
    thumbnailDataUrl: 'javascript:alert(1)',
    sourceKind: 'file',
  });
  assert.ok(sanitized !== null);
  assert.equal(sanitized?.fileId, 'f1');
  assert.equal(sanitized?.fileSize, 12345);
  assert.equal(sanitized?.positionSec, 120); // clamped to duration
  assert.equal(sanitized?.thumbnailDataUrl, undefined); // invalid data URI rejected

  const withValidThumb = normalizeStoredProgressRecord({
    fileId: 'f1',
    fileName: 'Show_S01E01.mp4',
    fileSize: 5000,
    positionSec: 42.5,
    durationSec: 120,
    updatedAt: 1700000001000,
    thumbnailDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    sourceKind: 'file',
  });
  assert.equal(withValidThumb?.thumbnailDataUrl, 'data:image/jpeg;base64,/9j/4AAQ');

  // 2. Deterministic last-write-wins merge preserves thumbnail & sourceUrl when newer tick omits them
  const olderWithThumb = {
    fileId: 'f1',
    fileName: 'Show_S01E01.mp4',
    fileSize: 5000,
    positionSec: 30,
    durationSec: 120,
    updatedAt: 1000,
    thumbnailDataUrl: 'data:image/jpeg;base64,OLDTHUMB',
    lastCapturedAtSec: 30,
    sourceKind: 'file' as const,
  };
  const newerWithoutThumb = {
    fileId: 'f1',
    fileName: 'Show_S01E01.mp4',
    fileSize: 5000,
    positionSec: 65,
    durationSec: 120,
    updatedAt: 2000,
    sourceKind: 'file' as const,
  };
  const mergedSingle = mergeResumeRecord(olderWithThumb, newerWithoutThumb);
  assert.equal(mergedSingle?.positionSec, 65);
  assert.equal(mergedSingle?.updatedAt, 2000);
  assert.equal(mergedSingle?.thumbnailDataUrl, 'data:image/jpeg;base64,OLDTHUMB');
  assert.equal(mergedSingle?.lastCapturedAtSec, 30);

  // 3. Map merge detects IndexedDB hydration (empty localStorage) AND legacy localStorage backfill
  const idbOnly = {
    f1: { ...newerWithoutThumb, thumbnailDataUrl: 'data:image/jpeg;base64,DBTHUMB' },
  };
  const hydrated = mergeResumeRecordMaps({}, idbOnly);
  assert.equal(hydrated.changed, true);
  assert.equal(hydrated.recordsToPushToDb.length, 0);
  assert.equal(hydrated.merged.f1.positionSec, 65);

  const legacyLocal = {
    f2: {
      fileId: 'f2',
      fileName: 'Legacy_Ep02.mkv',
      fileSize: 8000,
      positionSec: 90,
      durationSec: 1400,
      updatedAt: 3000,
      sourceKind: 'file' as const,
    },
  };
  const combined = mergeResumeRecordMaps(legacyLocal, idbOnly);
  assert.equal(combined.changed, true);
  assert.equal(Object.keys(combined.merged).length, 2);
  assert.deepEqual(
    combined.recordsToPushToDb.map((r) => r.fileId),
    ['f2']
  );

  // 4. Persistence throttle skips noisy identical ticks but flushes seeks, thumbnail updates, & completion
  assert.equal(shouldPersistProgressUpdate(undefined, olderWithThumb), true);
  assert.equal(
    shouldPersistProgressUpdate(olderWithThumb, {
      ...olderWithThumb,
      positionSec: 30.1,
      updatedAt: 1500,
    }),
    false
  );
  assert.equal(
    shouldPersistProgressUpdate(olderWithThumb, {
      ...olderWithThumb,
      positionSec: 30.8,
      updatedAt: 1500,
    }),
    true
  );
  assert.equal(
    shouldPersistProgressUpdate(olderWithThumb, {
      ...olderWithThumb,
      thumbnailDataUrl: 'data:image/jpeg;base64,POSTSEEK',
      updatedAt: 1050,
    }),
    true
  );
  assert.equal(
    shouldPersistProgressUpdate(olderWithThumb, {
      ...olderWithThumb,
      completed: true,
      updatedAt: 1050,
    }),
    true
  );

  // 5. Pure removal & stale pruning
  const afterRemove = removeProgressRecordFromMap(combined.merged, 'f1');
  assert.equal('f1' in afterRemove, false);
  assert.equal('f2' in afterRemove, true);
  assert.equal(removeProgressRecordFromMap(afterRemove, 'nonexistent'), afterRemove);

  const prunedIds = computePrunedRecordIds(
    [
      { ...olderWithThumb, fileId: 'oldest', updatedAt: 100 },
      { ...olderWithThumb, fileId: 'newest', updatedAt: 500 },
      { ...olderWithThumb, fileId: 'middle', updatedAt: 300 },
    ],
    2
  );
  assert.deepEqual(prunedIds, ['oldest']);
});

test('bufferingLogic estimates monotonic readyState percentages and buffered lead accurately', () => {
  assert.equal(clampMediaReadyState(-2), 0);
  assert.equal(clampMediaReadyState(99), 4);
  assert.equal(clampMediaReadyState(NaN), 0);

  assert.equal(getReadyStateStageLabel(0, 'file'), 'Initializing local file');
  assert.equal(getReadyStateStageLabel(0, 'url'), 'Connecting to media stream');
  assert.equal(getReadyStateStageLabel(1, 'url'), 'Reading stream metadata');

  assert.equal(
    computeBufferedAheadSeconds(
      [
        { start: 0, end: 12 },
        { start: 20, end: 35 },
      ],
      25
    ),
    10
  );
  assert.equal(computeBufferedAheadSeconds([{ start: 0, end: 5 }], 15), 0);

  const s0 = estimateBufferingProgress({
    status: 'opening',
    readyState: 0,
    networkState: 2,
    bufferedRanges: [],
    currentTime: 0,
    duration: 0,
    sourceKind: 'url',
  });
  const s1 = estimateBufferingProgress({
    status: 'opening',
    readyState: 1,
    networkState: 2,
    bufferedRanges: [{ start: 0, end: 2 }],
    currentTime: 0,
    duration: 120,
    sourceKind: 'url',
  });
  const s2 = estimateBufferingProgress({
    status: 'buffering',
    readyState: 2,
    networkState: 2,
    bufferedRanges: [{ start: 0, end: 4 }],
    currentTime: 0,
    duration: 120,
    sourceKind: 'url',
  });
  const s3 = estimateBufferingProgress({
    status: 'buffering',
    readyState: 3,
    networkState: 2,
    bufferedRanges: [{ start: 0, end: 8 }],
    currentTime: 0,
    duration: 120,
    sourceKind: 'url',
  });
  const s4Waiting = estimateBufferingProgress({
    status: 'buffering',
    readyState: 4,
    networkState: 1,
    bufferedRanges: [{ start: 0, end: 20 }],
    currentTime: 0,
    duration: 120,
    sourceKind: 'url',
  });
  const s4Ready = estimateBufferingProgress({
    status: 'ready',
    readyState: 4,
    networkState: 1,
    bufferedRanges: [{ start: 0, end: 20 }],
    currentTime: 0,
    duration: 120,
    sourceKind: 'url',
  });

  assert.ok(s0.percent < s1.percent);
  assert.ok(s1.percent < s2.percent);
  assert.ok(s2.percent < s3.percent);
  assert.ok(s3.percent < s4Waiting.percent);
  assert.equal(s4Waiting.percent, 99);
  assert.equal(s4Ready.percent, 100);
  assert.equal(s0.isStalled, true);
  assert.equal(s3.isStalled, false);
});

test('errorDiagnosticsLogic filters benign browser noise, synthesizes stacks, deduplicates repeats, and formats reports', () => {
  // Benign ResizeObserver / AbortError noise is suppressed
  assert.equal(
    isIgnorableBrowserNoise('ResizeObserver loop completed with undelivered notifications.'),
    true
  );
  assert.equal(
    normalizeCapturedError({
      source: 'promise',
      error: Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }),
    }),
    null
  );

  // Runtime error without Error.stack synthesizes location from filename:lineno:colno
  const e1 = normalizeCapturedError({
    source: 'runtime',
    message: 'Cannot decode track header',
    filename: 'http://localhost:3000/src/engine/MediaSessionController.ts',
    lineno: 412,
    colno: 18,
    timestamp: 100_000,
  });
  assert.ok(e1 !== null);
  assert.equal(e1?.title, 'Runtime Error');
  assert.equal(e1?.stack, 'at http://localhost:3000/src/engine/MediaSessionController.ts:412:18');

  // Coalesces identical error within dedupe window
  const e1Repeat = normalizeCapturedError({
    source: 'runtime',
    message: 'Cannot decode track header',
    stack: 'Error: Cannot decode track header\n    at decode (app.js:10:2)',
    timestamp: 105_000,
  });
  assert.ok(e1Repeat !== null);
  let list = appendCapturedError([], e1!);
  list = appendCapturedError(list, e1Repeat!);
  assert.equal(list.length, 1);
  assert.equal(list[0].count, 2);
  assert.ok(list[0].stack.includes('at decode'));

  // Distinct playback error prepends cleanly and formats diagnostic report
  const e2 = normalizeCapturedError({
    source: 'playback',
    message: 'Unsupported HEVC codec',
    context: 'Local file: sample.mkv (native)',
    stack: 'Error: Unsupported HEVC codec\n    at onError (MediaSessionController.ts:1540:7)',
    timestamp: 106_000,
  });
  assert.ok(e2 !== null);
  list = appendCapturedError(list, e2!);
  assert.equal(list.length, 2);
  assert.equal(list[0].source, 'playback');

  const report = formatErrorDiagnosticReport(list[0]);
  assert.ok(report.includes('[Heavenly Player Diagnostics] Playback Error'));
  assert.ok(report.includes('Context: Local file: sample.mkv (native)'));
  assert.ok(report.includes('Stack Trace:'));
  assert.ok(report.includes('MediaSessionController.ts:1540:7'));
});

test('browserMediaSession formats OS metadata cleanly, honors School Mode privacy, and clamps position state', () => {
  // Normal mode builds clean title + episode badge + valid data-URL artwork
  const meta = buildBrowserMediaMetadata({
    displayName: '[SubsPlease] Frieren - 03 (1080p).mkv',
    cleanedTitle: 'Frieren',
    episodeBadge: 'S01E03',
    schoolModeEnabled: false,
    artworkDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
  });
  assert.deepEqual(meta, {
    title: 'Frieren · S01E03',
    artist: 'Heavenly Player',
    album: 'Frieren',
    artworkSrc: 'data:image/jpeg;base64,/9j/4AAQ',
  });

  // Non-data-URL artwork is ignored safely
  const metaNoArt = buildBrowserMediaMetadata({
    displayName: 'Demo.mp4',
    schoolModeEnabled: false,
    artworkDataUrl: 'http://evil.example/track.jpg',
  });
  assert.equal(metaNoArt?.artworkSrc, null);

  // School Mode suppresses metadata completely so titles/frames never leak on OS lock screens
  const hidden = buildBrowserMediaMetadata({
    displayName: 'Frieren - 03.mkv',
    cleanedTitle: 'Frieren',
    episodeBadge: 'E03',
    schoolModeEnabled: true,
    artworkDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
  });
  assert.equal(hidden, null);

  // Position state clamps position <= duration and rejects non-positive duration
  assert.equal(
    buildSafeMediaPositionState({ durationSec: 0, positionSec: 5, playbackRate: 1 }),
    null
  );
  assert.deepEqual(
    buildSafeMediaPositionState({ durationSec: 120, positionSec: 140, playbackRate: 1.5 }),
    { duration: 120, position: 120, playbackRate: 1.5 }
  );
  assert.deepEqual(
    buildSafeMediaPositionState({ durationSec: 120, positionSec: -10, playbackRate: 0 }),
    { duration: 120, position: 0, playbackRate: 1 }
  );
});

test('sleepTimerLogic computes countdown labels, end-of-episode state, and gentle fade-out volume ramp', () => {
  const off = createOffSleepTimer();
  assert.equal(formatSleepTimerLabel(off), null);
  assert.equal(getSleepTimerRemainingSec(off), null);

  const ep = createEndOfEpisodeSleepTimer();
  assert.equal(formatSleepTimerLabel(ep), 'End of ep');

  const now = 1_000_000;
  const t30 = createTimedSleepTimer(30, now);
  assert.equal(getSleepTimerRemainingSec(t30, now), 1800);
  assert.equal(formatSleepTimerLabel(t30, now), '30m');
  assert.equal(formatSleepTimerLabel(t30, now + 1775_000), '25s');
  assert.equal(getSleepTimerRemainingSec(t30, now + 1900_000), 0);

  const t90 = createTimedSleepTimer(90, now);
  assert.equal(formatSleepTimerLabel(t90, now), '1h 30m');

  // Fade-out volume stays steady outside the 5s window and ramps smoothly to 0
  assert.equal(computeSleepFadeVolume(0.8, 12), 0.8);
  assert.equal(computeSleepFadeVolume(0.8, 5), 0.8);
  assert.equal(computeSleepFadeVolume(0.8, 2.5), 0.4);
  assert.equal(computeSleepFadeVolume(0.8, 1), 0.16);
  assert.equal(computeSleepFadeVolume(0.8, 0), 0);
});

test('bookmarkLogic visual editor clamps scrub times, formats deltas, re-sorts, and updates thumbnails safely', () => {
  assert.equal(clampBookmarkScrubTime(-5, 120), 0);
  assert.equal(clampBookmarkScrubTime(150.456, 120), 120);
  assert.equal(clampBookmarkScrubTime(42.349, 120), 42.35);

  // Inline thumbnail scrub math adapts cleanly across short clips and long episodes
  assert.equal(computeInlineThumbnailScrubTime(2, 48, 96, 16), 8); // half thumb on 16s clip -> +6s
  assert.equal(computeInlineThumbnailScrubTime(2, -120, 96, 16), 0); // clamped at 0
  assert.equal(computeInlineThumbnailScrubTime(14, 120, 96, 16), 16); // clamped at duration
  assert.equal(computeInlineThumbnailScrubTime(300, 96, 96, 1440), 386.4); // 6% window on 24m ep -> +86.4s
  assert.equal(computeInlineThumbnailScrubTime(1000, 96, 96, 7200), 1120); // capped at 120s per thumb width on 2h film

  assert.equal(formatBookmarkTimeDelta(10, 10.02), null);
  assert.equal(formatBookmarkTimeDelta(15, 10), '+5s');
  assert.equal(formatBookmarkTimeDelta(7.5, 10), '-2.5s');
  assert.equal(formatBookmarkTimeDelta(95, 20), '+1m 15s');
  assert.equal(formatBookmarkTimeDelta(10, 75), '-1m 05s');

  const first = upsertBookmarkForFile({}, {
    fileId: 'ep1',
    fileName: 'Ep1.mp4',
    timeSec: 12,
    thumbnailDataUrl: 'data:image/jpeg;base64,OLD1',
    now: 1000,
  });
  const second = upsertBookmarkForFile(first.nextMap, {
    fileId: 'ep1',
    fileName: 'Ep1.mp4',
    timeSec: 45,
    label: 'Boss entrance',
    thumbnailDataUrl: 'data:image/jpeg;base64,OLD2',
    now: 2000,
  });

  // Moving a default-labeled bookmark past another re-sorts chronologically and refreshes default label
  const movedDefault = updateBookmarkInMap(second.nextMap, 'ep1', first.bookmark.id, {
    timeSec: 80.5,
    label: first.bookmark.label, // unchanged auto-generated "Moment at 0:12"
    thumbnailDataUrl: 'data:image/jpeg;base64,NEW1',
    maxDurationSec: 120,
  });
  assert.ok(movedDefault.bookmark);
  assert.equal(movedDefault.bookmark.timeSec, 80.5);
  assert.equal(movedDefault.bookmark.label, 'Moment at 1:20');
  assert.equal(movedDefault.bookmark.thumbnailDataUrl, 'data:image/jpeg;base64,NEW1');
  assert.deepEqual(
    movedDefault.nextMap.ep1.map((b) => b.id),
    [second.bookmark.id, first.bookmark.id]
  );

  // Moving a custom-labeled bookmark preserves custom label & existing thumbnail when thumbnailDataUrl is omitted/invalid
  const movedCustom = updateBookmarkInMap(movedDefault.nextMap, 'ep1', second.bookmark.id, {
    timeSec: 999, // should clamp to maxDurationSec
    label: 'Boss entrance',
    thumbnailDataUrl: '',
    maxDurationSec: 120,
  });
  assert.ok(movedCustom.bookmark);
  assert.equal(movedCustom.bookmark.timeSec, 120);
  assert.equal(movedCustom.bookmark.label, 'Boss entrance');
  assert.equal(movedCustom.bookmark.thumbnailDataUrl, 'data:image/jpeg;base64,OLD2');
  assert.deepEqual(
    movedCustom.nextMap.ep1.map((b) => b.id),
    [first.bookmark.id, second.bookmark.id]
  );
});

test('seekSmoothLogic smoothly trails target during scrub/jump, converges cleanly, respects reduced motion, and detects pending seeks', () => {
  assert.equal(clampProgressPct(-12), 0);
  assert.equal(clampProgressPct(145), 100);
  assert.equal(clampProgressPct(Number.NaN), 0);

  assert.equal(shouldTreatDeltaAsSeekJump(10, 10.6), false);
  assert.equal(shouldTreatDeltaAsSeekJump(10, 18), true);

  // During active scrub, a single 16.67ms frame smoothly trails behind the mouse/touch target
  const step1 = stepSmoothSeekPercent(10, 60, 16.67, 'scrub', false);
  assert.equal(step1.settled, false);
  assert.ok(step1.value > 20 && step1.value < 32, `expected trailing follow, got ${step1.value}`);

  // Repeated frames converge monotonically and settle cleanly without overshoot
  let val = 10;
  let settled = false;
  for (let i = 0; i < 40; i++) {
    const res = stepSmoothSeekPercent(val, 60, 16.67, 'scrub', false);
    assert.ok(res.value >= val && res.value <= 60);
    val = res.value;
    if (res.settled) {
      settled = true;
      break;
    }
  }
  assert.equal(settled, true);
  assert.equal(val, 60);

  // Reduced motion and normal playback snap immediately without lag
  assert.deepEqual(stepSmoothSeekPercent(10, 60, 16.67, 'scrub', true), { value: 60, settled: true });
  assert.deepEqual(stepSmoothSeekPercent(10, 10.4, 16.67, 'playback', false), {
    value: 10.4,
    settled: true,
  });

  // Pending seek hold prevents snap-back flicker until media time converges
  assert.equal(isPendingSeekResolved(42, 10), false);
  assert.equal(isPendingSeekResolved(42, 41.7), true);
  assert.equal(isPendingSeekResolved(42, 42.3), true);
});

test('layoutTransitionLogic coordinates player stage recession across modals, popovers, viewports, mini-player, and reduced motion', () => {
  assert.equal(classifyActiveMenuSurface(null), 'none');
  assert.equal(classifyActiveMenuSurface('settings'), 'modal');
  assert.equal(classifyActiveMenuSurface('shortcuts'), 'modal');
  assert.equal(classifyActiveMenuSurface('bookmarks'), 'popover-right');
  assert.equal(classifyActiveMenuSurface('chapters'), 'popover-right');

  // Neutral playback state applies no transform layer
  const neutral = computePlayerStageLayout(null, {
    viewportWidth: 1440,
    isMiniPlayer: false,
    isIdle: false,
  });
  assert.equal(neutral.isRecessed, false);
  assert.equal(formatPlayerStageTransform(neutral), undefined);

  // Settings modal subtly recedes player stage with rounded framing
  const settingsDesktop = computePlayerStageLayout('settings', {
    viewportWidth: 1440,
    isMiniPlayer: false,
    isIdle: false,
  });
  assert.equal(settingsDesktop.isRecessed, true);
  assert.equal(settingsDesktop.surfaceKind, 'modal');
  assert.ok(settingsDesktop.scale < 1 && settingsDesktop.scale > 0.97);
  assert.equal(formatPlayerStageTransform(settingsDesktop), 'translate3d(0px, -2px, 0) scale(0.982)');

  // Right-anchored popover gently counterbalances left on desktop, upward on mobile sheet
  const popoverDesktop = computePlayerStageLayout('audio', {
    viewportWidth: 1440,
    isMiniPlayer: false,
    isIdle: false,
  });
  assert.equal(popoverDesktop.translateX, -10);
  assert.equal(popoverDesktop.translateY, 0);

  const popoverMobile = computePlayerStageLayout('audio', {
    viewportWidth: 390,
    isMiniPlayer: false,
    isIdle: false,
  });
  assert.equal(popoverMobile.translateX, 0);
  assert.equal(popoverMobile.translateY, -6);

  // Mini-player and reduced-motion never apply spatial transforms
  const mini = computePlayerStageLayout('settings', {
    viewportWidth: 1440,
    isMiniPlayer: true,
    isIdle: false,
  });
  assert.equal(mini.isRecessed, false);
  assert.equal(formatPlayerStageTransform(mini), undefined);

  const reduced = computePlayerStageLayout('settings', {
    viewportWidth: 1440,
    isMiniPlayer: false,
    isIdle: false,
    reducedMotion: true,
  });
  assert.equal(reduced.isRecessed, true);
  assert.equal(reduced.scale, 1);
  assert.equal(formatPlayerStageTransform(reduced), undefined);

  // Modal vs popover motion specs remain subtle and fast
  const modalSpec = getMenuSurfaceMotionSpec(true);
  const popoverSpec = getMenuSurfaceMotionSpec(false);
  assert.ok(modalSpec.initial.scale < popoverSpec.initial.scale);
  assert.equal(modalSpec.animate.scale, 1);
  assert.equal(popoverSpec.animate.scale, 1);
});

test('audioLogic computes Volume Boost (100-200%), brickwall boost limiter, Dialogue/Night compressor curves, and effective volume labels', () => {
  const flatEq = createDefaultEqSettings();

  // Clamping & normalization guard invalid or out-of-range inputs
  assert.equal(clampVolumeBoostPct(50), 100);
  assert.equal(clampVolumeBoostPct(260), 200);
  assert.equal(clampVolumeBoostPct(145.4), 145);
  assert.equal(clampVolumeBoostPct(Number.NaN), 100);
  assert.equal(normalizeLoudnessMode('night'), 'night');
  assert.equal(normalizeLoudnessMode('dialogue'), 'dialogue');
  assert.equal(normalizeLoudnessMode('unknown'), 'off');

  // Neutral 100% + Off keeps unity gain and bypasses compressor
  const neutral = computeMasterAudioBusParams(flatEq, 100, 'off');
  assert.equal(neutral.postBoostGainLinear, 1.0);
  assert.equal(neutral.compressorActive, false);
  assert.equal(neutral.limiterOnly, false);
  assert.equal(neutral.compressor.ratio, 1);

  // Boost > 100% with loudness Off engages transparent brickwall safety limiter
  const boosted = computeMasterAudioBusParams(flatEq, 160, 'off');
  assert.equal(boosted.boostPct, 160);
  assert.equal(boosted.postBoostGainLinear, 1.6);
  assert.equal(boosted.compressorActive, true);
  assert.equal(boosted.limiterOnly, true);
  assert.ok(boosted.compressor.ratio >= 12);
  assert.ok(boosted.compressor.thresholdDb <= -1);

  // Dialogue & Night Mode apply progressively stronger compression + makeup gain, capped safely
  const dialogue = computeMasterAudioBusParams(flatEq, 100, 'dialogue');
  const night = computeMasterAudioBusParams(flatEq, 100, 'night');
  assert.equal(dialogue.compressorActive, true);
  assert.equal(dialogue.limiterOnly, false);
  assert.equal(night.compressorActive, true);
  assert.ok(night.compressor.ratio > dialogue.compressor.ratio);
  assert.ok(night.compressor.thresholdDb < dialogue.compressor.thresholdDb);
  assert.ok(night.postBoostGainLinear > dialogue.postBoostGainLinear);

  // Combined 200% boost + Night Mode caps feeding gain safely at <= 2.6x
  const extreme = computeMasterAudioBusParams(flatEq, 200, 'night');
  assert.ok(extreme.postBoostGainLinear <= 2.6);
  assert.equal(extreme.compressorActive, true);

  // Effective volume label reflects base volume * boost cleanly
  assert.equal(formatEffectiveVolumeLabel(1, 100, false), '100%');
  assert.equal(formatEffectiveVolumeLabel(1, 175, false), '175%');
  assert.equal(formatEffectiveVolumeLabel(0.5, 160, false), '80%');
  assert.equal(formatEffectiveVolumeLabel(0.8, 150, true), 'Muted');
});

test('episodePosterLogic handles view mode normalization, sample timestamps, poster resolution, episode search, and LRU cache', () => {
  // View mode normalization defaults cleanly to list
  assert.equal(normalizeEpisodesViewMode('grid'), 'grid');
  assert.equal(normalizeEpisodesViewMode('list'), 'list');
  assert.equal(normalizeEpisodesViewMode('poster'), 'list');
  assert.equal(normalizeEpisodesViewMode(undefined), 'list');

  // Representative poster sample timestamps avoid black fade-ins and clip endings
  assert.equal(computePosterSampleTime(0), 0);
  assert.equal(computePosterSampleTime(Number.NaN), 0);
  const shortSample = computePosterSampleTime(10);
  assert.ok(shortSample >= 1.5 && shortSample <= 3.0);
  const fullAnimeSample = computePosterSampleTime(1440); // 24 min episode
  assert.equal(fullAnimeSample, 12);
  const tinySample = computePosterSampleTime(0.8);
  assert.ok(tinySample > 0 && tinySample < 0.8);

  // Aspect-preserving poster dimensions stay even and within bounds
  assert.deepEqual(computePosterDimensions(1920, 1080), { width: 320, height: 180 });
  const fourByThree = computePosterDimensions(640, 480);
  assert.equal(fourByThree.height, 180);
  assert.equal(fourByThree.width, 240);
  assert.deepEqual(computePosterDimensions(0, 0), { width: 320, height: 180 });

  // Poster URL resolution prefers saved resume frame > sampled poster > null, rejecting unsafe URLs
  const ep = {
    id: 'Show/S01E01.mp4',
    fileId: 'fp-ep1',
    fileName: 'Show_S01E01.mp4',
    fileSize: 1024,
  };
  const key = getEpisodePosterCacheKey(ep);
  assert.equal(key, 'fp-ep1');
  assert.equal(
    resolveEpisodePosterUrl(
      ep,
      {
        'fp-ep1': {
          fileId: 'fp-ep1',
          fileName: 'Show_S01E01.mp4',
          fileSize: 1024,
          positionSec: 42,
          durationSec: 1440,
          updatedAt: 1000,
          thumbnailDataUrl: 'data:image/jpeg;base64,SAVED',
        },
      },
      { [key]: 'data:image/jpeg;base64,SAMPLED' }
    ),
    'data:image/jpeg;base64,SAVED'
  );
  assert.equal(
    resolveEpisodePosterUrl(ep, {}, { [key]: 'data:image/jpeg;base64,SAMPLED' }),
    'data:image/jpeg;base64,SAMPLED'
  );
  assert.equal(
    resolveEpisodePosterUrl(ep, {}, { [key]: 'javascript:alert(1)' }),
    null
  );

  // Card display formatting & multi-token episode search filtering
  const mkFile = (name: string) => new File(['video'], name, { type: 'video/mp4' });
  const queue = buildSortedEpisodeQueue([
    { file: mkFile('Frieren_S01E01_Journeys_End.mp4'), relativePath: 'Frieren/Season 01/Frieren_S01E01_Journeys_End.mp4' },
    { file: mkFile('Frieren_S01E02_Magic.mp4'), relativePath: 'Frieren/Season 01/Frieren_S01E02_Magic.mp4' },
    { file: mkFile('Frieren_S02E01_North.mp4'), relativePath: 'Frieren/Season 02/Frieren_S02E01_North.mp4' },
    { file: mkFile('Frieren_OVA01_Memories.mp4'), relativePath: 'Frieren_OVA01_Memories.mp4' },
  ]);
  const grouped = groupEpisodesBySeason(queue);
  const firstDisplay = formatEpisodeCardDisplay(grouped.groups[0].items[0], 0, true);
  assert.equal(firstDisplay.code, 'E01');
  assert.equal(firstDisplay.seasonShort, 'S01');
  assert.equal(firstDisplay.title, 'Journeys End');
  assert.ok(!firstDisplay.title.includes('— S01 · Ep 1'));

  // Underscore-delimited OVA filename groups into Specials and extracts its subtitle
  const specialsGroup = grouped.groups.find((g) => g.isSpecials);
  assert.ok(specialsGroup);
  const ovaDisplay = formatEpisodeCardDisplay(specialsGroup.items[0], 0, true);
  assert.equal(ovaDisplay.code, 'SP01');
  assert.equal(ovaDisplay.title, 'Memories');

  const byTitle = filterEpisodeGroupsByQuery(grouped.groups, 'magic');
  assert.equal(byTitle.length, 1);
  assert.equal(byTitle[0].items.length, 1);
  assert.equal(byTitle[0].items[0].item.episode, 2);

  const bySeasonEpCode = filterEpisodeGroupsByQuery(grouped.groups, 's02e01');
  assert.equal(bySeasonEpCode.length, 1);
  assert.equal(bySeasonEpCode[0].items[0].item.season, 2);

  const empty = filterEpisodeGroupsByQuery(grouped.groups, 'nonexistent-arc');
  assert.equal(empty.length, 0);

  // Bounded LRU eviction preserves newest keys
  const lru = new Map<string, string>([
    ['a', '1'],
    ['b', '2'],
    ['c', '3'],
  ]);
  evictPosterCacheLru(lru, 2);
  assert.deepEqual(Array.from(lru.keys()), ['b', 'c']);
});

test('subtitleStyleLogic clamps scale, normalizes invalid values, and generates contrast-safe styles', () => {
  assert.equal(clampSubtitleFontScalePct(40), 75);
  assert.equal(clampSubtitleFontScalePct(220), 160);
  assert.equal(clampSubtitleFontScalePct(113), 115);
  assert.equal(clampSubtitleFontScalePct(Number.NaN), 100);

  const normalized = normalizeSubtitleAppearance({
    fontScalePct: 142,
    backgroundStyle: 'outline',
    position: 'raised',
  });
  assert.deepEqual(normalized, {
    fontScalePct: 140,
    backgroundStyle: 'outline',
    position: 'raised',
  });
  assert.equal(isDefaultSubtitleAppearance(DEFAULT_SUBTITLE_APPEARANCE), true);
  assert.equal(isDefaultSubtitleAppearance(normalized), false);

  const fallback = normalizeSubtitleAppearance({
    fontScalePct: -10,
    backgroundStyle: 'neon-glow' as unknown as 'outline',
    position: 'top-left' as unknown as 'raised',
  });
  assert.deepEqual(fallback, {
    fontScalePct: 75,
    backgroundStyle: 'translucent',
    position: 'standard',
  });

  const outlineStyle = computeSubtitleOverlayStyle(normalized);
  assert.ok(outlineStyle.textStyle.fontSize.startsWith('clamp('));
  assert.ok(outlineStyle.textStyle.textShadow && outlineStyle.textStyle.textShadow.includes('rgba(0,0,0'));
  assert.ok(!outlineStyle.boxClassName.includes('bg-'));

  const solidStyle = computeSubtitleOverlayStyle({
    ...DEFAULT_SUBTITLE_APPEARANCE,
    backgroundStyle: 'solid',
  });
  assert.ok(solidStyle.boxClassName.includes('bg-[#030712]'));

  // Controls visible always keeps safe clearance above the transport bar
  assert.notEqual(
    computeSubtitleBottomClass('low', true),
    computeSubtitleBottomClass('low', false)
  );
  assert.notEqual(
    computeSubtitleBottomClass('raised', false),
    computeSubtitleBottomClass('standard', false)
  );
});

test('chapterLogic resolveChapterStepTarget handles next chapter, restart current, and previous chapter stepping', () => {
  const chapters = normalizeChaptersForDisplay(
    [
      { title: 'Prologue', start: 0, end: 90 },
      { title: 'Opening', start: 90, end: 180 },
      { title: 'Act 1', start: 180, end: 600 },
    ],
    600
  );

  // Next chapter advances cleanly and returns null on final chapter
  assert.equal(resolveChapterStepTarget(chapters, 10, 'next')?.chapter.title, 'Opening');
  assert.equal(resolveChapterStepTarget(chapters, 90, 'next')?.chapter.title, 'Act 1');
  assert.equal(resolveChapterStepTarget(chapters, 200, 'next'), null);
  assert.equal(resolveChapterStepTarget([], 10, 'next'), null);

  // Previous chapter restarts current when > 3s into chapter
  const restart = resolveChapterStepTarget(chapters, 98, 'prev');
  assert.equal(restart?.chapter.title, 'Opening');
  assert.equal(restart?.restartedCurrent, true);

  // Previous chapter jumps back to earlier chapter when <= 3s into current chapter
  const back = resolveChapterStepTarget(chapters, 92, 'prev');
  assert.equal(back?.chapter.title, 'Prologue');
  assert.equal(back?.restartedCurrent, false);

  // At chapter 0 start, restarts chapter 0 cleanly
  const first = resolveChapterStepTarget(chapters, 1, 'prev');
  assert.equal(first?.chapter.title, 'Prologue');
  assert.equal(first?.restartedCurrent, true);
});

test('episode and chapter keyboard shortcuts have conflict-free defaults and crisp PgUp/PgDn formatting', () => {
  const defaults = createDefaultShortcuts();
  assert.equal(defaults.prevEpisode, 'Shift+KeyP');
  assert.equal(defaults.nextEpisode, 'Shift+KeyN');
  assert.equal(defaults.prevChapter, 'PageUp');
  assert.equal(defaults.nextChapter, 'PageDown');

  // Every default shortcut binding is unique
  const seen = new Set<string>();
  for (const def of SHORTCUT_DEFINITIONS) {
    assert.ok(!seen.has(def.defaultKey), `Duplicate default shortcut key: ${def.defaultKey}`);
    seen.add(def.defaultKey);
  }

  assert.equal(formatBindingLabel('PageUp'), 'PgUp');
  assert.equal(formatBindingLabel('PageDown'), 'PgDn');
  assert.deepEqual(parseBindingKeycaps('PageUp'), ['PgUp']);
  assert.deepEqual(parseBindingKeycaps('Shift+KeyN'), ['Shift', 'N']);

  // Saved custom map claiming Shift+KeyN leaves newly added nextEpisode unbound cleanly
  const merged = mergeSavedShortcuts(defaults, { playPause: 'Shift+KeyN' });
  assert.equal(merged.playPause, 'Shift+KeyN');
  assert.equal(merged.nextEpisode, '');
  assert.equal(merged.prevEpisode, 'Shift+KeyP');
});

test('transport bar and top chrome slide-up motion specs, hover/focus retention, and cursor auto-hide', () => {
  // Entrance lifts cleanly to y:0 with decelerating cinema settle curve
  const enter = getTransportBarMotionSpec(true, false);
  assert.deepEqual(enter.animate, { opacity: 1, y: 0, scale: 1 });
  assert.deepEqual(enter.transition.ease, TRANSPORT_ENTER_EASE);
  assert.ok(enter.transition.duration > 0.22 && enter.transition.duration <= 0.32);

  // Exit slides gently downward with smooth accelerating exit curve
  const exit = getTransportBarMotionSpec(false, false);
  assert.equal(exit.animate.opacity, 0);
  assert.ok(exit.animate.y > 0);
  assert.ok(exit.animate.scale < 1);
  assert.deepEqual(exit.transition.ease, TRANSPORT_EXIT_EASE);
  assert.ok(exit.transition.duration < enter.transition.duration);

  // Reduced motion eliminates vertical travel and scale shift
  const reducedHidden = getTransportBarMotionSpec(false, true);
  assert.deepEqual(reducedHidden.animate, { opacity: 0, y: 0, scale: 1 });
  assert.ok(reducedHidden.transition.duration <= 0.15);

  // Top chrome coordinates opposite vertical direction
  const topHidden = getTopChromeMotionSpec(false, false);
  assert.equal(topHidden.animate.opacity, 0);
  assert.ok(topHidden.animate.y < 0);
  const topReduced = getTopChromeMotionSpec(false, true);
  assert.equal(topReduced.animate.y, 0);

  // Hover and keyboard focus prevent transport bar from auto-hiding during playback
  const baseVis = {
    isLocked: false,
    isMiniPlayer: false,
    isPlaying: true,
    hasOpenOverlay: false,
    controlsVisible: false,
    isControlsHovered: false,
    isControlsFocused: false,
  };
  assert.equal(shouldKeepControlsVisible(baseVis), false);
  assert.equal(shouldKeepControlsVisible({ ...baseVis, isControlsHovered: true }), true);
  assert.equal(shouldKeepControlsVisible({ ...baseVis, isControlsFocused: true }), true);
  assert.equal(shouldKeepControlsVisible({ ...baseVis, isPlaying: false }), true);
  assert.equal(shouldKeepControlsVisible({ ...baseVis, isLocked: true, isControlsHovered: true }), false);
  assert.equal(shouldKeepControlsVisible({ ...baseVis, isMiniPlayer: true, controlsVisible: true }), false);

  // Stage cursor hides strictly during uninterrupted playback with hidden chrome
  const baseCursor = {
    isIdle: false,
    isMiniPlayer: false,
    isLocked: false,
    isPlaying: true,
    effectiveControlsVisible: false,
    hasOpenOverlay: false,
    magnifierActive: false,
  };
  assert.equal(shouldHideStageCursor(baseCursor), true);
  assert.equal(shouldHideStageCursor({ ...baseCursor, effectiveControlsVisible: true }), false);
  assert.equal(shouldHideStageCursor({ ...baseCursor, isPlaying: false }), false);
  assert.equal(shouldHideStageCursor({ ...baseCursor, isLocked: true }), false);
  assert.equal(shouldHideStageCursor({ ...baseCursor, magnifierActive: true }), false);
  assert.equal(shouldHideStageCursor({ ...baseCursor, hasOpenOverlay: true }), false);
});

test('splitCompareLogic clamps divider, computes swapped clip-paths, summarizes enhancements, and drives mini-player seek/visibility', () => {
  // Divider clamping & stepping
  assert.equal(clampSplitPositionPct(50), 50);
  assert.equal(clampSplitPositionPct(-10), 5);
  assert.equal(clampSplitPositionPct(120), 95);
  assert.equal(clampSplitPositionPct(Number.NaN), 50);
  assert.equal(stepSplitPositionPct(50, 10), 60);
  assert.equal(stepSplitPositionPct(92, 10), 95);
  assert.equal(stepSplitPositionPct(7, -10), 5);

  // Pointer mapping inside stage rect
  assert.equal(computeSplitPointerPct(600, 100, 1000), 50);
  assert.equal(computeSplitPointerPct(100, 100, 1000), 5);
  assert.equal(computeSplitPointerPct(1200, 100, 1000), 95);
  assert.equal(computeSplitPointerPct(250, 0, 0), 50);

  // Clip-path math for Original on left vs swapped Original on right
  assert.equal(computeSplitRawClipPath(50, false), 'inset(0 50.00% 0 0)');
  assert.equal(computeSplitRawClipPath(30, false), 'inset(0 70.00% 0 0)');
  assert.equal(computeSplitRawClipPath(30, true), 'inset(0 0 0 30.00%)');

  // Visual enhancement detection & summary labels
  const neutral = {
    preset: 'neutral',
    brightness: 1,
    contrast: 1,
    saturation: 1,
    gamma: 1,
    warmth: 0,
    hue: 0,
  };
  assert.equal(hasActiveVisualEnhancement('off', neutral), false);
  assert.equal(formatSplitEnhancementSummary('off', 'mid', neutral), 'Enhanced (Neutral)');

  const mono = { ...neutral, preset: 'monochrome', saturation: 0 };
  assert.equal(hasActiveVisualEnhancement('off', mono), true);
  assert.equal(formatSplitEnhancementSummary('off', 'mid', mono), 'Monochrome');
  assert.equal(formatSplitEnhancementSummary('A+A', 'high', mono), 'Anime4K A+A VL · Monochrome');

  // Side labels hide cleanly when handle approaches left or right edge
  const centerLabels = getSplitSideLabels(50, false, 'Monochrome');
  assert.deepEqual(centerLabels, {
    leftLabel: 'Original',
    rightLabel: 'Monochrome',
    showLeft: true,
    showRight: true,
  });
  assert.equal(getSplitSideLabels(10, false, 'Monochrome').showLeft, false);
  assert.equal(getSplitSideLabels(90, false, 'Monochrome').showRight, false);
  const swappedLabels = getSplitSideLabels(50, true, 'Monochrome');
  assert.equal(swappedLabels.leftLabel, 'Monochrome');
  assert.equal(swappedLabels.rightLabel, 'Original');

  // Mini-player progress, click-to-seek, and hover/focus/paused control reveal
  assert.equal(computeMiniPlayerProgressPct(30, 120), 25);
  assert.equal(computeMiniPlayerProgressPct(150, 120), 100);
  assert.equal(computeMiniPlayerProgressPct(10, 0), 0);
  assert.equal(computeMiniPlayerSeekTime(200, 100, 200, 120), 60);
  assert.equal(computeMiniPlayerSeekTime(50, 100, 200, 120), 0);
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 30, duration: 120, key: 'ArrowRight' }),
    35
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({
      currentTime: 30,
      duration: 120,
      key: 'ArrowLeft',
      shiftKey: true,
    }),
    15
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 2, duration: 120, key: 'ArrowLeft' }),
    0
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 118, duration: 120, key: 'ArrowUp' }),
    120
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 50, duration: 120, key: 'Home' }),
    0
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 50, duration: 120, key: 'End' }),
    120
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 50, duration: 120, key: 'Tab' }),
    null
  );
  assert.equal(
    computeMiniPlayerKeyboardSeekTime({ currentTime: 10, duration: 0, key: 'ArrowRight' }),
    null
  );
  assert.equal(
    shouldShowMiniPlayerControls({ isPlaying: true, isHovered: false, isFocused: false }),
    false
  );
  assert.equal(
    shouldShowMiniPlayerControls({ isPlaying: true, isHovered: true, isFocused: false }),
    true
  );
  assert.equal(
    shouldShowMiniPlayerControls({ isPlaying: false, isHovered: false, isFocused: false }),
    true
  );
});

test('bookmarkMarkdown parses rich inline/list syntax safely and rejects unsafe link protocols', () => {
  assert.equal(sanitizeMarkdownHref('https://example.com/scene?t=42'), 'https://example.com/scene?t=42');
  assert.equal(sanitizeMarkdownHref('http://localhost:3000/test'), 'http://localhost:3000/test');
  assert.equal(sanitizeMarkdownHref('javascript:alert(1)'), null);
  assert.equal(sanitizeMarkdownHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeMarkdownHref('vbscript:msgbox(1)'), null);

  const blocks = parseBookmarkMarkdown(
    '**Key dialogue** with *sakuga* cuts, ~~old~~, `frame 42`, [ref](https://example.com/Anime_(film)) and [bad](javascript:alert(1))\n- First point\n- Second *point*'
  );
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, 'paragraph');
  if (blocks[0].type === 'paragraph') {
    assert.deepEqual(
      blocks[0].tokens.filter((t) => t.type !== 'text'),
      [
        { type: 'bold', value: 'Key dialogue' },
        { type: 'italic', value: 'sakuga' },
        { type: 'strike', value: 'old' },
        { type: 'code', value: 'frame 42' },
        { type: 'link', label: 'ref', href: 'https://example.com/Anime_(film)' },
      ]
    );
    assert.equal(
      blocks[0].tokens.some((t) => t.type === 'text' && t.value === 'bad'),
      true
    );
    assert.equal(
      blocks[0].tokens.some((t) => t.type === 'text' && t.value.includes(')')),
      false
    );
  }

  assert.equal(blocks[1].type, 'list');
  if (blocks[1].type === 'list') {
    assert.equal(blocks[1].items.length, 2);
    assert.deepEqual(blocks[1].items[1], [
      { type: 'text', value: 'Second ' },
      { type: 'italic', value: 'point' },
    ]);
  }

  assert.equal(
    stripBookmarkMarkdown('**Bold** *italic* `code` [link](https://a.com/Wiki_(test)) [bad](javascript:alert(1))\n- item'),
    'Bold italic code link bad item'
  );
});

test('bookmarkLogic normalizes tags, persists notes/tags, filters by query & tag, and exports Markdown', () => {
  assert.deepEqual(normalizeBookmarkTags('#Sakuga, Fight Scene, sakuga, #OST #ost'), [
    'sakuga',
    'fight-scene',
    'ost',
  ]);
  assert.equal(normalizeBookmarkTags('a, b, c, d, e, f, g, h, i, j').length, 8);

  const r1 = upsertBookmarkForFile({}, {
    fileId: 'ep1',
    fileName: 'Demo_01.mp4',
    timeSec: 12.5,
    label: 'Final Clash',
    note: '**Incredible** animation at `0:12`',
    tags: '#Sakuga, favorite',
    now: 1000,
  });
  assert.equal(r1.bookmark.note, '**Incredible** animation at `0:12`');
  assert.deepEqual(r1.bookmark.tags, ['sakuga', 'favorite']);

  const r2 = upsertBookmarkForFile(r1.nextMap, {
    fileId: 'ep1',
    fileName: 'Demo_01.mp4',
    timeSec: 45,
    label: 'Theme Drop',
    note: 'Strings enter softly',
    tags: ['ost', 'favorite'],
    now: 2000,
  });

  const list = r2.nextMap.ep1;
  assert.deepEqual(collectBookmarkTags(list), [
    { tag: 'favorite', count: 2 },
    { tag: 'ost', count: 1 },
    { tag: 'sakuga', count: 1 },
  ]);

  assert.equal(filterBookmarks(list, '', 'ost').length, 1);
  assert.equal(filterBookmarks(list, 'incredible', null).length, 1);
  assert.equal(filterBookmarks(list, '#sakuga 0:12', null).length, 1);
  assert.equal(filterBookmarks(list, 'strings', 'sakuga').length, 0);

  const updated = updateBookmarkInMap(r2.nextMap, 'ep1', r1.bookmark.id, {
    note: '   ',
    tags: [],
  });
  assert.equal(updated.bookmark?.note, undefined);
  assert.equal(updated.bookmark?.tags, undefined);

  const md = exportBookmarksToMarkdown('Demo_01.mp4', list);
  assert.match(md, /^# Bookmarks — Demo_01\.mp4/);
  assert.match(md, /\*\*0:12\*\* — Final Clash \(#sakuga #favorite\)/);
  assert.match(md, /\*\*Incredible\*\* animation at `0:12`/);
});

test('chapterLogic filters chapters by title, number, timestamp & skip cue keyword and splits highlight segments', () => {
  const chapters = normalizeChaptersForDisplay(
    [
      { title: 'Cold Open', start: 0, end: 15 },
      { title: 'Opening Theme', start: 15, end: 45 },
      { title: 'Act I: The Forest', start: 45, end: 90 },
      { title: 'Boss Encounter', start: 90, end: 130 },
      { title: 'Ending Credits', start: 130, end: 150 },
    ],
    150
  );

  assert.equal(filterChapters(chapters, '').length, 5);
  assert.deepEqual(
    filterChapters(chapters, 'boss').map((c) => c.title),
    ['Boss Encounter']
  );
  assert.deepEqual(
    filterChapters(chapters, 'forest act').map((c) => c.title),
    ['Act I: The Forest']
  );
  assert.deepEqual(
    filterChapters(chapters, 'intro').map((c) => c.title),
    ['Opening Theme']
  );
  assert.deepEqual(
    filterChapters(chapters, 'outro').map((c) => c.title),
    ['Ending Credits']
  );
  assert.deepEqual(
    filterChapters(chapters, '#3').map((c) => c.title),
    ['Act I: The Forest']
  );
  assert.deepEqual(
    filterChapters(chapters, '1:30').map((c) => c.title),
    ['Boss Encounter']
  );
  assert.equal(filterChapters(chapters, 'nonexistent').length, 0);

  assert.deepEqual(splitChapterMatchSegments('Boss Encounter', 'boss'), [
    { text: 'Boss', matched: true },
    { text: ' Encounter', matched: false },
  ]);
  assert.deepEqual(splitChapterMatchSegments('Act I: The Forest', 'the forest'), [
    { text: 'Act I: ', matched: false },
    { text: 'The', matched: true },
    { text: ' ', matched: false },
    { text: 'Forest', matched: true },
  ]);
});

test('shortcutMenuLogic supports synonym filtering, match highlighting, category counts, fallback recovery, and tablist keyboard navigation', () => {
  const entries = buildShortcutMenuEntries(createDefaultShortcuts(), {
    schoolModeEnabled: true,
    panicShortcutEnabled: true,
  });

  // Synonym & keycap alias queries
  const screenshotHits = filterShortcutMenuEntries(entries, 'screenshot', 'All');
  assert.deepEqual(
    screenshotHits.map((e) => e.id),
    ['captureFrame']
  );
  const arrowLeftHits = filterShortcutMenuEntries(entries, 'arrow left', 'All');
  assert.ok(arrowLeftHits.some((e) => e.id === 'seekBackShort'));
  assert.ok(filterShortcutMenuEntries(entries, 'spacebar', 'All').some((e) => e.id === 'playPause'));

  // Live category counts across all tabs
  const zoomCounts = getShortcutCategoryCounts(entries, 'zoom');
  assert.equal(zoomCounts.All, 1);
  assert.equal(zoomCounts.Playback, 0);
  assert.equal(zoomCounts['Tracks & Video'], 1);

  // Cross-category zero-hit recovery when filtering "zoom" inside Playback
  const fallbacks = findFallbackCategoryMatches(entries, 'zoom', 'Playback');
  assert.deepEqual(fallbacks, [{ category: 'Tracks & Video', count: 1 }]);
  assert.deepEqual(findFallbackCategoryMatches(entries, 'zoom', 'Tracks & Video'), []);
  assert.deepEqual(findFallbackCategoryMatches(entries, 'zoom', 'All'), []);

  // WAI-ARIA tablist keyboard navigation
  assert.equal(resolveNextShortcutCategoryTab('All', 'ArrowRight'), 'Playback');
  assert.equal(resolveNextShortcutCategoryTab('All', 'ArrowLeft'), 'School Mode');
  assert.equal(resolveNextShortcutCategoryTab('School Mode', 'ArrowRight'), 'All');
  assert.equal(resolveNextShortcutCategoryTab('Navigation', 'Home'), 'All');
  assert.equal(resolveNextShortcutCategoryTab('Navigation', 'End'), 'School Mode');
  assert.equal(resolveNextShortcutCategoryTab('Navigation', 'Enter'), null);

  // Match highlighting on labels and keycaps
  assert.deepEqual(splitShortcutMatchSegments('Toggle Zoom framing', 'zoom'), [
    { text: 'Toggle ', matched: false },
    { text: 'Zoom', matched: true },
    { text: ' framing', matched: false },
  ]);
  assert.equal(isShortcutKeycapMatched('←', 'arrow left'), true);
  assert.equal(isShortcutKeycapMatched('Space', 'spacebar'), true);
  assert.equal(isShortcutKeycapMatched('F', 'shift+f'), true);
  assert.equal(isShortcutKeycapMatched('K', 'shift+f'), false);
});

test('episodePosterLogic enables shared poster sampling for List & Grid and formats unified episode badge indicators', () => {
  assert.equal(shouldSampleEpisodePosters('list'), true);
  assert.equal(shouldSampleEpisodePosters('grid'), true);

  const mkFile = (name: string, size = 1024 * 1024) =>
    ({ name, size, lastModified: 1 } as unknown as File);

  const queue = buildSortedEpisodeQueue([
    {
      file: mkFile('[Sub] Heavenly Quest - S01E01 - Awakening.mp4', 2_000_000),
      relativePath: 'Heavenly Quest/[Sub] Heavenly Quest - S01E01 - Awakening.mp4',
    },
    {
      file: mkFile('[Sub] Heavenly Quest - S01E02 - Citadel.mp4', 2_500_000),
      relativePath: 'Heavenly Quest/[Sub] Heavenly Quest - S01E02 - Citadel.mp4',
    },
    {
      file: mkFile('[Sub] Heavenly Quest - OVA 01 - Bonus.mp4', 1_500_000),
      relativePath: 'Heavenly Quest/[Sub] Heavenly Quest - OVA 01 - Bonus.mp4',
    },
  ]);
  const grouped = groupEpisodesBySeason(queue);
  const season1 = grouped.groups.find((g) => g.seasonNumber === 1)!;
  const specials = grouped.groups.find((g) => g.isSpecials)!;

  // Playing episode inside season group
  const b0 = formatEpisodeBadgeMeta(season1.items[0], 0, true, undefined, true);
  assert.equal(b0.codeBadge, 'E01');
  assert.equal(b0.statusKind, 'playing');
  assert.equal(b0.statusLabel, 'Playing');
  assert.equal(b0.isSpecial, false);

  // Watched episode outside season group includes S01 prefix
  const b1 = formatEpisodeBadgeMeta(
    season1.items[1],
    1,
    false,
    {
      fileId: 'f2',
      fileName: season1.items[1].item.fileName,
      fileSize: 2_500_000,
      positionSec: 1400,
      durationSec: 1440,
      completed: true,
      updatedAt: 2000,
    },
    false
  );
  assert.equal(b1.codeBadge, 'S01E02');
  assert.equal(b1.statusKind, 'watched');
  assert.equal(b1.statusLabel, 'Watched');
  assert.equal(b1.progressPct, 100);

  // In-progress episode
  const bInProgress = formatEpisodeBadgeMeta(
    season1.items[1],
    1,
    true,
    {
      fileId: 'f2',
      fileName: season1.items[1].item.fileName,
      fileSize: 2_500_000,
      positionSec: 720,
      durationSec: 1440,
      completed: false,
      updatedAt: 2500,
    },
    false
  );
  assert.equal(bInProgress.statusKind, 'in-progress');
  assert.equal(bInProgress.statusLabel, '12:00');
  assert.equal(bInProgress.progressPct, 50);

  // Sub-1-second opening does not show noisy "Resume 0:00"
  const bSubSecond = formatEpisodeBadgeMeta(
    season1.items[1],
    1,
    true,
    {
      fileId: 'f2',
      fileName: season1.items[1].item.fileName,
      fileSize: 2_500_000,
      positionSec: 0.6,
      durationSec: 2.5,
      completed: false,
      updatedAt: 2600,
    },
    false
  );
  assert.equal(bSubSecond.statusKind, 'unwatched');
  assert.equal(bSubSecond.statusLabel, null);
  assert.equal(bSubSecond.progressPct, 0);

  // Special / OVA episode
  const bSp = formatEpisodeBadgeMeta(specials.items[0], 0, true, undefined, false);
  assert.equal(bSp.codeBadge, 'SP01');
  assert.equal(bSp.kindBadge, 'OVA');
  assert.equal(bSp.isSpecial, true);
  assert.equal(bSp.statusKind, 'unwatched');
  assert.equal(bSp.statusLabel, null);
});

test('filterTranscriptCues and splitTranscriptMatchSegments match dialogue, speaker, and effective timestamp', () => {
  const cues = [
    { id: 'cue-0', index: 0, start: 5, end: 8, text: 'Welcome to the academy.', speaker: 'Narrator' },
    { id: 'cue-1', index: 1, start: 65, end: 69, text: 'Watch the northern ridge!', speaker: 'Hana' },
    { id: 'cue-2', index: 2, start: 125, end: 130, text: 'We move at dawn.\nStay sharp.', speaker: 'Kenji' },
  ];

  // Empty query preserves all cues
  assert.equal(filterTranscriptCues(cues, '   ').length, 3);

  // Multi-token across speaker + dialogue text
  const hanaRidge = filterTranscriptCues(cues, 'hana ridge');
  assert.deepEqual(
    hanaRidge.map((c) => c.id),
    ['cue-1']
  );

  // Effective timestamp search accounts for subtitle delaySec (+5s shifts 65s -> 1:10)
  const shiftedMatch = filterTranscriptCues(cues, '1:10', 5);
  assert.deepEqual(
    shiftedMatch.map((c) => c.id),
    ['cue-1']
  );

  // Case-insensitive match highlighting preserves original text verbatim
  const segs = splitTranscriptMatchSegments('Watch the Northern Ridge!', 'ridge watch');
  assert.equal(segs.map((s) => s.text).join(''), 'Watch the Northern Ridge!');
  assert.deepEqual(
    segs.filter((s) => s.matched).map((s) => s.text),
    ['Watch', 'Ridge']
  );
});

test('resolveTablistNavigationIndex handles ArrowLeft/ArrowRight wrapping, Home/End, and edge cases', () => {
  assert.equal(resolveTablistNavigationIndex(0, 6, 'ArrowRight'), 1);
  assert.equal(resolveTablistNavigationIndex(5, 6, 'ArrowRight'), 0);
  assert.equal(resolveTablistNavigationIndex(0, 6, 'ArrowLeft'), 5);
  assert.equal(resolveTablistNavigationIndex(3, 6, 'Home'), 0);
  assert.equal(resolveTablistNavigationIndex(1, 6, 'End'), 5);
  assert.equal(resolveTablistNavigationIndex(2, 6, 'Enter'), null);
  assert.equal(resolveTablistNavigationIndex(0, 0, 'ArrowRight'), null);
});

test('folderLogic detects external subtitles, keeps them out of skippedCount, and pairs sidecar subtitles accurately', () => {
  assert.equal(isExternalSubtitleFilename('episode01.ass'), true);
  assert.equal(isExternalSubtitleFilename('episode01.SSA'), true);
  assert.equal(isExternalSubtitleFilename('episode01.en.srt'), true);
  assert.equal(isExternalSubtitleFilename('captions.vtt'), true);
  assert.equal(isExternalSubtitleFilename('episode01.mkv'), false);
  assert.equal(isExternalSubtitleFilename('cover.jpg'), false);

  const mkFile = (name: string, size = 1024, lastModified = 1000) =>
    ({ name, size, lastModified } as unknown as File);

  // Subtitle-only drop
  const subOnly = buildTemporaryDropPlaylist([
    mkFile('Frieren - 01.ass', 4200),
    mkFile('Frieren - 01.en.srt', 3100),
  ]);
  assert.equal(subOnly.items.length, 0);
  assert.equal(subOnly.skippedCount, 0);
  assert.equal(subOnly.subtitleFiles.length, 2);

  // Exact stem + language suffix + ASS priority over VTT/SRT
  const matched = matchSidecarSubtitlesForVideo('Frieren - 01.mp4', [
    mkFile('Frieren - 01.en.srt'),
    mkFile('Frieren - 01.vtt'),
    mkFile('Frieren - 01.ass'),
    mkFile('Frieren - 02.ass'),
  ]);
  assert.deepEqual(
    matched.map((f) => f.name),
    ['Frieren - 01.ass', 'Frieren - 01.vtt', 'Frieren - 01.en.srt']
  );

  // Single video + loosely named subtitle attaches all dropped subtitles with matched/ASS first
  const singleDrop = buildTemporaryDropPlaylist([
    mkFile('movie.mp4', 900_000),
    mkFile('english_subs.srt', 2000),
    mkFile('typeset.ass', 4000),
  ]);
  assert.equal(singleDrop.items.length, 1);
  assert.equal(singleDrop.skippedCount, 0);
  const singleMap = resolveCompanionSubtitlesForDrop(singleDrop.items, singleDrop.subtitleFiles);
  assert.deepEqual(
    singleMap.get(getLocalFileSidecarKey(singleDrop.items[0].file))?.map((f) => f.name),
    ['typeset.ass', 'english_subs.srt']
  );

  // Multi-video playlist pairs each episode strictly to its own matching sidecar subtitle
  const multiDrop = buildTemporaryDropPlaylist([
    mkFile('Show - 01.mp4', 500_000),
    mkFile('Show - 02.mp4', 510_000),
    mkFile('Show - 01.en.ass', 4000),
    mkFile('Show - 02.srt', 3000),
  ]);
  const multiMap = resolveCompanionSubtitlesForDrop(multiDrop.items, multiDrop.subtitleFiles);
  assert.deepEqual(
    multiMap.get(getLocalFileSidecarKey(multiDrop.items[0].file))?.map((f) => f.name),
    ['Show - 01.en.ass']
  );
  assert.deepEqual(
    multiMap.get(getLocalFileSidecarKey(multiDrop.items[1].file))?.map((f) => f.name),
    ['Show - 02.srt']
  );
});

test('cross-file bookmark search matches video filenames and exportAllBookmarksToMarkdown groups chronologically by file', () => {
  const bms = [
    {
      id: 'b1',
      fileId: 'f1',
      fileName: 'Frieren_01.mkv',
      timeSec: 120,
      label: 'Opening bridge',
      note: '**Soft strings** fade in',
      tags: ['ost', 'intro'],
      createdAt: 100,
    },
    {
      id: 'b2',
      fileId: 'f1',
      fileName: 'Frieren_01.mkv',
      timeSec: 45,
      label: 'Cold open',
      tags: ['sakuga'],
      createdAt: 200,
    },
    {
      id: 'b3',
      fileId: 'f2',
      fileName: 'Dungeon_04.mp4',
      timeSec: 310,
      label: 'Boss reveal',
      tags: ['sakuga'],
      createdAt: 300,
    },
  ];

  // Cross-file filename query + tag filter
  const byFile = filterBookmarks(bms, 'dungeon_04', null);
  assert.deepEqual(byFile.map((b) => b.id), ['b3']);

  const byTagAndFile = filterBookmarks(bms, 'frieren', 'sakuga');
  assert.deepEqual(byTagAndFile.map((b) => b.id), ['b2']);

  // Grouped Markdown export orders bookmarks chronologically within each file
  const md = exportAllBookmarksToMarkdown(bms);
  assert.ok(md.includes('## Frieren_01.mkv'));
  assert.ok(md.includes('## Dungeon_04.mp4'));
  assert.ok(md.indexOf('0:45') < md.indexOf('2:00'));
  assert.ok(md.includes('(#ost #intro)'));
  assert.ok(md.includes('  **Soft strings** fade in'));
});

test('formatPlaybackDiagnosticsReport builds a clean multi-line clipboard summary with optional lastError', () => {
  const report = formatPlaybackDiagnosticsReport({
    engine: 'native',
    container: 'WEBM',
    fileName: 'clip.webm',
    fileSizeBytes: 2_097_152,
    videoCodec: 'VP9',
    videoDecoder: 'HTMLVideoElement',
    resolution: '1920×1080',
    sourceFps: 24,
    measuredFps: 23.98,
    displayHz: 60,
    framesPresented: 240,
    framesDropped: 0,
    audioCodec: 'OPUS',
    audioChannels: 2,
    audioSampleRate: 48000,
    audioGraphStatus: 'connected',
    subtitleRenderMode: 'libass-wasm',
    embeddedFonts: ['Migu 1P'],
    anime4kStatus: 'active',
    anime4kBackend: 'webgl2',
    anime4kNote: 'Mode A',
    maxPlaybackRate: 5,
    actualPlaybackRate: 1.25,
    chapterCount: 4,
    recoveryReason: null,
    lastError: 'Transient decode warning',
  });

  assert.ok(report.includes('Heavenly Player Playback Diagnostics'));
  assert.ok(report.includes('File: clip.webm'));
  assert.ok(report.includes('Size: 2.0 MB'));
  assert.ok(report.includes('Subtitle Engine: libass-wasm'));
  assert.ok(report.includes('Embedded Fonts: Migu 1P'));
  assert.ok(report.includes('Chapters: 4 detected'));
  assert.ok(report.includes('Last Error: Transient decode warning'));
});

test('spring physics presets, menu surface springs, and velocity-aware mini-player corner snapping stay calibrated and accessible', () => {
  // All spring presets are well-damped (zeta between 0.85 and 1.05 — tactile without wobble)
  for (const spring of [
    STAGE_OVERLAY_SPRING,
    MINI_PLAYER_LAYOUT_SPRING,
    MODAL_SURFACE_SPRING,
    POPOVER_SURFACE_SPRING,
    HUD_BADGE_SPRING,
  ]) {
    assert.equal(spring.type, 'spring');
    assert.ok(spring.stiffness >= 300 && spring.stiffness <= 550);
    assert.ok(spring.damping > 0 && spring.mass > 0);
    const zeta = spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass));
    assert.ok(zeta >= 0.85 && zeta <= 1.05, `Expected critically balanced damping ratio, got ${zeta}`);
  }

  // Normal vs reduced-motion transitions for player stage overlays & mini-player FLIP layout
  const overlaySpring = getStageOverlayTransition(false);
  const overlayReduced = getStageOverlayTransition(true);
  assert.equal(overlaySpring.type, 'spring');
  assert.equal(overlayReduced.type, 'tween');
  assert.ok(overlayReduced.duration <= 0.1);

  const miniSpring = getMiniPlayerLayoutTransition(false);
  const miniReduced = getMiniPlayerLayoutTransition(true);
  assert.equal(miniSpring.type, 'spring');
  assert.equal(miniReduced.type, 'tween');

  // Menu surfaces use spring-in on y/scale + crisp tween on opacity & exit; reduced-motion removes travel
  const modalMotion = getMenuSurfaceMotionSpec(true, false);
  const popoverMotion = getMenuSurfaceMotionSpec(false, false);
  const reducedModalMotion = getMenuSurfaceMotionSpec(true, true);
  assert.equal(modalMotion.enterTransition.y.type, 'spring');
  assert.equal(modalMotion.enterTransition.scale.type, 'spring');
  assert.equal(modalMotion.enterTransition.opacity.type, 'tween');
  assert.equal(modalMotion.exitTransition.type, 'tween');
  assert.equal(popoverMotion.enterTransition.y.type, 'spring');
  assert.equal(reducedModalMotion.initial.y, 0);
  assert.equal(reducedModalMotion.initial.scale, 1);
  assert.equal(reducedModalMotion.enterTransition.y.type, 'tween');

  // Corner dock classes & pixel anchors stay distinct and keep top corners clear of the top header
  assert.equal(getMiniPlayerCornerClasses('bottom-right'), 'bottom-4 right-4');
  assert.equal(getMiniPlayerCornerClasses('bottom-left'), 'bottom-4 left-4');
  assert.equal(getMiniPlayerCornerClasses('top-right'), 'top-16 right-4');
  assert.equal(getMiniPlayerCornerClasses('top-left'), 'top-16 left-4');
  assert.deepEqual(computeMiniPlayerCornerAnchor('bottom-right', 360, 203, 1440, 900), { left: 1064, top: 681 });
  assert.deepEqual(computeMiniPlayerCornerAnchor('bottom-left', 360, 203, 1440, 900), { left: 16, top: 681 });
  assert.deepEqual(computeMiniPlayerCornerAnchor('top-right', 360, 203, 1440, 900), { left: 1064, top: 64 });
  assert.deepEqual(computeMiniPlayerCornerAnchor('top-left', 360, 203, 1440, 900), { left: 16, top: 64 });

  // Quadrant snapping without velocity
  assert.equal(
    resolveMiniPlayerSnapCorner({ centerX: 200, centerY: 700, viewportWidth: 1440, viewportHeight: 900 }),
    'bottom-left'
  );
  assert.equal(
    resolveMiniPlayerSnapCorner({ centerX: 1200, centerY: 180, viewportWidth: 1440, viewportHeight: 900 }),
    'top-right'
  );
  assert.equal(
    resolveMiniPlayerSnapCorner({ centerX: 220, centerY: 180, viewportWidth: 1440, viewportHeight: 900 }),
    'top-left'
  );

  // Velocity lookahead carries a brisk flick across the center divider into the intended corner
  assert.equal(
    resolveMiniPlayerSnapCorner({
      centerX: 800,
      centerY: 500,
      viewportWidth: 1440,
      viewportHeight: 900,
      velocityX: -1500,
      velocityY: -1200,
    }),
    'top-left'
  );

  // Non-finite viewport/velocity inputs fall back safely
  assert.equal(
    resolveMiniPlayerSnapCorner({
      centerX: 900,
      centerY: 600,
      viewportWidth: Number.NaN,
      viewportHeight: 0,
      velocityX: Number.POSITIVE_INFINITY,
    }),
    'bottom-right'
  );
});

test('bookmark success badge and transport marker spring motion specs are crisp, subtle, and honor reduced motion', () => {
  for (const spring of [BOOKMARK_BADGE_SPRING, BOOKMARK_MARKER_SPRING]) {
    assert.equal(spring.type, 'spring');
    assert.ok(spring.stiffness >= 450 && spring.stiffness <= 560);
    assert.ok(spring.damping > 0 && spring.mass > 0);
    // Slightly livelier micro-pop damping ratio (0.68 <= zeta <= 0.85): tactile without cartoonish bounce
    const zeta = spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass));
    assert.ok(zeta >= 0.68 && zeta <= 0.85, `Expected tactile micro-pop damping ratio, got ${zeta}`);
  }

  // Bookmark success badge: normal spring scale vs reduced-motion opacity tween
  const badgeSpring = getBookmarkSaveBadgeMotionSpec(false);
  const badgeReduced = getBookmarkSaveBadgeMotionSpec(true);
  assert.ok(badgeSpring.initial.scale < 1 && badgeSpring.initial.scale >= 0.8);
  assert.equal(badgeSpring.animate.scale, 1);
  assert.equal(badgeSpring.transition.scale.type, 'spring');
  assert.equal(badgeSpring.transition.opacity.type, 'tween');
  assert.ok(badgeSpring.iconInitialScale < 1);
  assert.equal(badgeSpring.iconAnimateScale, 1);

  assert.equal(badgeReduced.initial.scale, 1);
  assert.equal(badgeReduced.initial.y, 0);
  assert.equal(badgeReduced.transition.scale.type, 'tween');
  assert.equal(badgeReduced.iconInitialScale, 1);

  // Transport timeline bookmark markers: steady vs just-saved emphasis pulse vs reduced motion
  const steadyMarker = getBookmarkMarkerMotionSpec(false, false);
  const justSavedMarker = getBookmarkMarkerMotionSpec(true, false);
  const reducedMarker = getBookmarkMarkerMotionSpec(true, true);

  assert.ok(steadyMarker.initial.scale < 0.5);
  assert.equal(steadyMarker.animate.scale, 1);
  assert.equal(steadyMarker.transition.scale.type, 'spring');
  assert.equal(steadyMarker.pulseKeyframes, null);
  assert.equal(steadyMarker.showHaloRing, false);

  assert.equal(justSavedMarker.transition.scale.type, 'spring');
  assert.deepEqual(justSavedMarker.pulseKeyframes, [0.78, 1.32, 1]);
  assert.equal(justSavedMarker.showHaloRing, true);

  assert.equal(reducedMarker.initial.scale, 1);
  assert.equal(reducedMarker.exit.scale, 1);
  assert.equal(reducedMarker.transition.scale.type, 'tween');
  assert.equal(reducedMarker.pulseKeyframes, null);
  assert.equal(reducedMarker.showHaloRing, false);
});

test('iPad drawer, side-menu, and bottom-sheet spring open/close specs, velocity handoff, stage continuity, and swipe dismissal are calibrated and accessible', () => {
  // Critically damped iPad drawer open, close, and content springs (no wobble or bounce-back)
  assert.equal(DRAWER_SLIDE_SPRING.type, 'spring');
  const drawerOpenZeta =
    DRAWER_SLIDE_SPRING.damping /
    (2 * Math.sqrt(DRAWER_SLIDE_SPRING.stiffness * DRAWER_SLIDE_SPRING.mass));
  assert.ok(drawerOpenZeta >= 0.92 && drawerOpenZeta <= 1.06, `Expected critically damped drawer open spring, got ${drawerOpenZeta}`);

  assert.equal(DRAWER_EXIT_SPRING.type, 'spring');
  const drawerExitZeta =
    DRAWER_EXIT_SPRING.damping /
    (2 * Math.sqrt(DRAWER_EXIT_SPRING.stiffness * DRAWER_EXIT_SPRING.mass));
  assert.ok(drawerExitZeta >= 1.0 && drawerExitZeta <= 1.15, `Expected brisk critically/overdamped drawer exit spring, got ${drawerExitZeta}`);

  assert.equal(DRAWER_CONTENT_SPRING.type, 'spring');
  const drawerContentZeta =
    DRAWER_CONTENT_SPRING.damping /
    (2 * Math.sqrt(DRAWER_CONTENT_SPRING.stiffness * DRAWER_CONTENT_SPRING.mass));
  assert.ok(drawerContentZeta >= 0.92 && drawerContentZeta <= 1.06, `Expected critically damped drawer content spring, got ${drawerContentZeta}`);
  assert.equal(DRAWER_EXIT_EASE.length, 4);

  // Velocity handoff attaches clamped swipe inertia to DRAWER_EXIT_SPRING and degrades cleanly under reduced motion
  const restingExit = getDrawerExitSpringWithVelocity(0, false);
  assert.equal(restingExit.type, 'spring');
  assert.equal('velocity' in restingExit ? restingExit.velocity : undefined, undefined);

  const flickExit = getDrawerExitSpringWithVelocity(920, false);
  assert.equal(flickExit.type, 'spring');
  assert.equal('velocity' in flickExit ? flickExit.velocity : undefined, 920);

  const clampedFlickExit = getDrawerExitSpringWithVelocity(9000, false);
  assert.equal(clampedFlickExit.type, 'spring');
  assert.equal('velocity' in clampedFlickExit ? clampedFlickExit.velocity : undefined, 2400);

  const reducedExit = getDrawerExitSpringWithVelocity(920, true);
  assert.equal(reducedExit.type, 'tween');

  // Adaptive presentation resolution across iPad, desktop, and mobile
  assert.equal(resolveOverlayPresentation({ modal: false, variant: 'drawer', viewportWidth: 1024 }), 'side-drawer');
  assert.equal(resolveOverlayPresentation({ modal: false, variant: 'drawer', viewportWidth: 768 }), 'side-drawer');
  assert.equal(resolveOverlayPresentation({ modal: false, variant: 'side-menu', viewportWidth: 1024 }), 'side-menu');
  assert.equal(resolveOverlayPresentation({ modal: false, variant: 'drawer', viewportWidth: 390 }), 'bottom-sheet');
  assert.equal(resolveOverlayPresentation({ modal: true, variant: 'drawer', viewportWidth: 390 }), 'modal');

  // Episodes drawer receives dedicated 'drawer-right' stage counterbalance on desktop & mobile
  assert.equal(classifyActiveMenuSurface('episodes'), 'drawer-right');
  const stageDrawerDesktop = computePlayerStageLayout('episodes', {
    viewportWidth: 1440,
    isMiniPlayer: false,
    isIdle: false,
  });
  assert.equal(stageDrawerDesktop.surfaceKind, 'drawer-right');
  assert.equal(stageDrawerDesktop.isRecessed, true);
  assert.ok(stageDrawerDesktop.translateX < -15);
  assert.ok(stageDrawerDesktop.scale < 0.99 && stageDrawerDesktop.scale > 0.96);

  const stageDrawerMobile = computePlayerStageLayout('episodes', {
    viewportWidth: 390,
    isMiniPlayer: false,
    isIdle: false,
  });
  assert.equal(stageDrawerMobile.surfaceKind, 'drawer-right');
  assert.equal(stageDrawerMobile.translateX, 0);
  assert.ok(stageDrawerMobile.translateY < 0);

  const stageDrawerReduced = computePlayerStageLayout('episodes', {
    viewportWidth: 1440,
    isMiniPlayer: false,
    isIdle: false,
    reducedMotion: true,
  });
  assert.equal(stageDrawerReduced.scale, 1);
  assert.equal(stageDrawerReduced.translateX, 0);

  // Side drawer uses spring physics on BOTH open and close with solid spatial opacity
  assert.equal(DRAWER_SCALE_SPRING.type, 'spring');
  assert.ok((DRAWER_SCALE_SPRING.restDelta ?? 1) <= 0.005);
  const rightDrawer = getOverlayPresentationMotionSpec('side-drawer', 'right', false, 680);
  const leftDrawer = getOverlayPresentationMotionSpec('side-drawer', 'left', false);
  assert.equal(rightDrawer.initial.x, '103%');
  assert.equal(rightDrawer.animate.x, '0%');
  assert.equal(rightDrawer.exit.x, '103%');
  assert.ok(rightDrawer.initial.opacity >= 0.85 && rightDrawer.exit.opacity >= 0.8);
  assert.equal(rightDrawer.enterTransition.x.type, 'spring');
  assert.equal(rightDrawer.enterTransition.scale, DRAWER_SCALE_SPRING);
  assert.ok('x' in rightDrawer.exitTransition && rightDrawer.exitTransition.x.type === 'spring');
  assert.equal(
    'x' in rightDrawer.exitTransition && rightDrawer.exitTransition.x.type === 'spring'
      ? rightDrawer.exitTransition.x.velocity
      : undefined,
    680
  );
  assert.equal(leftDrawer.initial.x, '-103%');
  assert.equal(leftDrawer.exit.x, '-103%');

  // Side menu slides horizontally from its anchor edge
  const rightMenu = getOverlayPresentationMotionSpec('side-menu', 'right', false);
  const leftMenu = getOverlayPresentationMotionSpec('side-menu', 'left', false);
  assert.ok(typeof rightMenu.initial.x === 'number' && rightMenu.initial.x > 0);
  assert.equal(rightMenu.animate.x, 0);
  assert.ok(typeof rightMenu.exit.x === 'number' && rightMenu.exit.x > 0);
  assert.ok(typeof leftMenu.initial.x === 'number' && leftMenu.initial.x < 0);

  // Bottom sheet slides vertically up/down with spring physics on both open and close
  const sheet = getOverlayPresentationMotionSpec('bottom-sheet', 'right', false);
  assert.equal(sheet.initial.y, '103%');
  assert.equal(sheet.animate.y, '0%');
  assert.equal(sheet.exit.y, '103%');
  assert.equal(sheet.enterTransition.y.type, 'spring');
  assert.ok('y' in sheet.exitTransition && sheet.exitTransition.y.type === 'spring');

  // Reduced motion collapses all directional travel to opacity-only tween
  const reducedDrawer = getOverlayPresentationMotionSpec('side-drawer', 'right', true, 680);
  assert.equal(reducedDrawer.initial.x, 0);
  assert.equal(reducedDrawer.exit.x, 0);
  assert.equal(reducedDrawer.enterTransition.x.type, 'tween');
  assert.ok('type' in reducedDrawer.exitTransition && reducedDrawer.exitTransition.type === 'tween');

  // Swipe-to-dismiss evaluates distance and flick velocity safely per surface
  assert.equal(
    shouldDismissDrawerOnSwipe({ presentation: 'side-drawer', align: 'right', offsetX: 90, offsetY: 4 }),
    true
  );
  assert.equal(
    shouldDismissDrawerOnSwipe({ presentation: 'side-drawer', align: 'right', offsetX: 40, offsetY: 0, velocityX: 450 }),
    true
  );
  assert.equal(
    shouldDismissDrawerOnSwipe({ presentation: 'side-drawer', align: 'right', offsetX: 30, offsetY: 0, velocityX: 80 }),
    false
  );
  assert.equal(
    shouldDismissDrawerOnSwipe({ presentation: 'side-drawer', align: 'left', offsetX: -90, offsetY: 0 }),
    true
  );
  assert.equal(
    shouldDismissDrawerOnSwipe({ presentation: 'bottom-sheet', offsetX: 0, offsetY: 92 }),
    true
  );
  assert.equal(
    shouldDismissDrawerOnSwipe({ presentation: 'modal', offsetX: 200, offsetY: 200, velocityX: 900 }),
    false
  );
});

test('bookmarkExportLogic builds sanitized filenames and exports chronologically sorted JSON and RFC-4180 CSV', () => {
  // Sanitized export filenames strip video extensions & unsafe characters
  assert.equal(
    buildBookmarkExportFilename('[SubsPlease] Frieren - 01 (1080p).mkv', 'json'),
    '[SubsPlease] Frieren - 01 (1080p)-bookmarks.json'
  );
  assert.equal(
    buildBookmarkExportFilename('Episode: 01 / "Pilot"?*.mp4', 'csv'),
    'Episode- 01 - -Pilot-bookmarks.csv'
  );
  assert.equal(buildBookmarkExportFilename('   ', 'json'), 'video-bookmarks.json');

  const sampleBookmarks = [
    {
      id: 'bm_late',
      fileId: 'f1',
      fileName: 'Frieren_S01E01.webm',
      timeSec: 125.456,
      label: 'Ending "Credits", Part 2',
      tags: ['ost', 'ending'],
      note: 'Great **string** melody,\nwith "quoted" line',
      thumbnailDataUrl: 'data:image/jpeg;base64,SHOULD_BE_OMITTED',
      createdAt: Date.UTC(2026, 0, 10, 12, 30, 0),
    },
    {
      id: 'bm_early',
      fileId: 'f1',
      fileName: 'Frieren_S01E01.webm',
      timeSec: 14.2,
      label: 'Opening shot',
      tags: ['sakuga'],
      note: 'Crisp lineart',
      createdAt: Date.UTC(2026, 0, 10, 12, 15, 0),
    },
  ];

  // JSON export sorts chronologically, adheres to schemaVersion 1, and excludes base64 thumbnails
  const exportedAtMs = Date.UTC(2026, 0, 11, 8, 0, 0);
  const jsonStr = exportBookmarksToJson('Frieren_S01E01.webm', sampleBookmarks, exportedAtMs);
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.source, 'Heavenly Player');
  assert.equal(parsed.fileName, 'Frieren_S01E01.webm');
  assert.equal(parsed.exportedAt, '2026-01-11T08:00:00.000Z');
  assert.equal(parsed.count, 2);
  assert.deepEqual(
    parsed.bookmarks.map((b: { id: string }) => b.id),
    ['bm_early', 'bm_late']
  );
  assert.equal(parsed.bookmarks[0].timestamp, '0:14');
  assert.equal(parsed.bookmarks[0].timeSec, 14.2);
  assert.equal(parsed.bookmarks[1].timestamp, '2:05');
  assert.equal(parsed.bookmarks[1].timeSec, 125.46);
  assert.deepEqual(parsed.bookmarks[1].tags, ['ost', 'ending']);
  assert.equal('thumbnailDataUrl' in parsed.bookmarks[1], false);

  // CSV field escaping follows RFC 4180 strictly
  assert.equal(escapeCsvField('plain'), 'plain');
  assert.equal(escapeCsvField('hello, world'), '"hello, world"');
  assert.equal(escapeCsvField('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvField('line1\nline2'), '"line1\nline2"');

  // CSV export includes header, chronological rows, semicolon-joined tags, and RFC-4180 quoting
  const csvStr = exportBookmarksToCsv('Frieren_S01E01.webm', sampleBookmarks);
  assert.ok(csvStr.startsWith('timestamp,time_sec,label,tags,note,created_at,file_name\r\n'));
  assert.ok(csvStr.includes('0:14,14.2,Opening shot,sakuga,Crisp lineart,2026-01-10T12:15:00.000Z,Frieren_S01E01.webm\r\n'));
  assert.ok(
    csvStr.includes(
      '2:05,125.46,"Ending ""Credits"", Part 2",ost; ending,"Great **string** melody,\nwith ""quoted"" line",2026-01-10T12:30:00.000Z,Frieren_S01E01.webm\r\n'
    )
  );
});

test('animeTracker computes live pending syncing results and quick-glance header sync badge states accurately', () => {
  const mkProviders = (overrides?: {
    anilist?: Partial<ProviderConnectionConfig>;
    mal?: Partial<ProviderConnectionConfig>;
  }): Record<'anilist' | 'mal', ProviderConnectionConfig> => ({
    anilist: {
      enabled: false,
      connected: false,
      ...overrides?.anilist,
    },
    mal: {
      enabled: false,
      connected: false,
      ...overrides?.mal,
    },
  });

  const baseMatch: ConfirmedAnimeMatch = {
    title: "Frieren: Beyond Journey's End",
    episode: 1,
    totalEpisodes: 28,
    anilistId: 154587,
    malId: 52991,
    confirmedAt: 1000,
    source: 'detected',
  };

  // Hidden completely when trackers are off, file is unmatched, and filename is not anime
  const hidden = computeAnimeSyncBadgeState({
    providers: mkProviders(),
    trackingRecord: null,
    isLikelyAnime: false,
  });
  assert.equal(hidden.visible, false);
  assert.equal(hidden.overallState, 'off');

  // Visible quiet "Sync off" indicator for likely-anime filenames when trackers are off
  const likelyAnimeOff = computeAnimeSyncBadgeState({
    providers: mkProviders(),
    trackingRecord: null,
    isLikelyAnime: true,
  });
  assert.equal(likelyAnimeOff.visible, true);
  assert.equal(likelyAnimeOff.overallState, 'off');
  assert.equal(likelyAnimeOff.shortLabel, 'Sync off');

  // Enabled but disconnected providers report honest "Local" state (never fake cloud sync)
  const localOnly = computeAnimeSyncBadgeState({
    providers: mkProviders({ anilist: { enabled: true, connected: false } }),
    trackingRecord: null,
    isLikelyAnime: true,
  });
  assert.equal(localOnly.overallState, 'local');
  assert.equal(localOnly.providersLabel, 'AL');

  // Connected providers without confirmed match show "Match" / ready state
  const bothConnected = mkProviders({
    anilist: { enabled: true, connected: true, accessToken: 'tok-al' },
    mal: { enabled: true, connected: true, accessToken: 'tok-mal' },
  });
  const readyUnmatched = computeAnimeSyncBadgeState({
    providers: bothConnected,
    trackingRecord: null,
    isLikelyAnime: true,
  });
  assert.equal(readyUnmatched.overallState, 'ready');
  assert.equal(readyUnmatched.shortLabel, 'Match');
  assert.equal(readyUnmatched.providersLabel, 'AL · MAL');

  // buildPendingSyncResults marks only enabled+connected target providers as actively syncing
  const pendingAll = buildPendingSyncResults(bothConnected);
  assert.equal(pendingAll.anilist?.status, 'syncing');
  assert.equal(pendingAll.mal?.status, 'syncing');

  const syncingBadge = computeAnimeSyncBadgeState({
    providers: bothConnected,
    trackingRecord: {
      fileId: 'f1',
      match: baseMatch,
      markedWatching: true,
      endPromptHandled: false,
      watchedConfirmed: false,
      providerResults: pendingAll,
    },
    isLikelyAnime: true,
  });
  assert.equal(syncingBadge.overallState, 'syncing');
  assert.equal(syncingBadge.shortLabel, 'Syncing');
  assert.equal(syncingBadge.providersLabel, 'AL · MAL');

  // Both providers synced -> green "Synced" with AL · MAL
  const syncedBadge = computeAnimeSyncBadgeState({
    providers: bothConnected,
    trackingRecord: {
      fileId: 'f1',
      match: baseMatch,
      markedWatching: true,
      endPromptHandled: false,
      watchedConfirmed: false,
      providerResults: {
        anilist: { provider: 'anilist', status: 'synced', message: 'Watching', updatedProgress: 1 },
        mal: { provider: 'mal', status: 'synced', message: 'Watching', updatedProgress: 1 },
      },
    },
    isLikelyAnime: true,
  });
  assert.equal(syncedBadge.overallState, 'synced');
  assert.equal(syncedBadge.shortLabel, 'Synced');
  assert.equal(syncedBadge.providersLabel, 'AL · MAL');
  assert.ok(syncedBadge.tooltip.includes('AniList: Synced (Ep 1)'));
  assert.ok(syncedBadge.tooltip.includes('MyAnimeList: Synced (Ep 1)'));

  // One synced + one failed -> "Partial" (never hides per-provider failure)
  const partialBadge = computeAnimeSyncBadgeState({
    providers: bothConnected,
    trackingRecord: {
      fileId: 'f1',
      match: baseMatch,
      markedWatching: true,
      endPromptHandled: false,
      watchedConfirmed: false,
      providerResults: {
        anilist: { provider: 'anilist', status: 'synced', message: 'Watching', updatedProgress: 1 },
        mal: { provider: 'mal', status: 'error', message: 'Token expired' },
      },
    },
    isLikelyAnime: true,
  });
  assert.equal(partialBadge.overallState, 'partial');
  assert.equal(partialBadge.shortLabel, 'Partial');
  assert.ok(partialBadge.tooltip.includes('MyAnimeList: Token expired'));

  // Retry targeting only MAL preserves AniList's existing synced status while marking MAL syncing
  const retryMal = buildPendingSyncResults(bothConnected, {
    anilist: { provider: 'anilist', status: 'synced', message: 'Watching', updatedProgress: 1 },
    mal: { provider: 'mal', status: 'error', message: 'Token expired' },
  }, ['mal']);
  assert.equal(retryMal.anilist?.status, 'synced');
  assert.equal(retryMal.mal?.status, 'syncing');

  // All enabled providers errored -> "Sync error"
  const errorBadge = computeAnimeSyncBadgeState({
    providers: bothConnected,
    trackingRecord: {
      fileId: 'f1',
      match: baseMatch,
      markedWatching: true,
      endPromptHandled: false,
      watchedConfirmed: false,
      providerResults: {
        anilist: { provider: 'anilist', status: 'error', message: 'Rate limited' },
        mal: { provider: 'mal', status: 'error', message: 'Network offline' },
      },
    },
    isLikelyAnime: true,
  });
  assert.equal(errorBadge.overallState, 'error');
  assert.equal(errorBadge.shortLabel, 'Sync error');
});

test('subtitleStyleLogic fade-in and fade-out state machine retains outgoing cues cleanly without ghosting across tracks', () => {
  assert.ok(SUBTITLE_FADE_IN_MS >= 100 && SUBTITLE_FADE_IN_MS <= 200);
  assert.ok(SUBTITLE_FADE_OUT_MS >= 100 && SUBTITLE_FADE_OUT_MS <= 200);

  const cueA = { id: 'c1', index: 0, start: 0.5, end: 2.5, text: 'First line' };
  const cueB = { id: 'c2', index: 1, start: 2.5, end: 5.0, text: 'Second line' };
  const cueC = { id: 'c3', index: 2, start: 6.0, end: 8.0, text: 'Third line' };

  assert.equal(getSubtitleCueSignature([]), '');
  assert.notEqual(getSubtitleCueSignature([cueA]), getSubtitleCueSignature([cueB]));

  // Starts hidden when no cues are active
  const s0 = transitionBasicSubtitleFadeState(EMPTY_SUBTITLE_FADE_SNAPSHOT, {
    enabled: true,
    contextKey: 'file1:track1:basic-text',
    activeCues: [],
  });
  assert.equal(s0.phase, 'hidden');
  assert.equal(s0.renderedCues.length, 0);

  // Silence -> cue A enters visible state with cue A
  const s1 = transitionBasicSubtitleFadeState(s0, {
    enabled: true,
    contextKey: 'file1:track1:basic-text',
    activeCues: [cueA],
  });
  assert.equal(s1.phase, 'visible');
  assert.deepEqual(s1.renderedCues, [cueA]);

  // Identical tick returns same reference (avoids redundant React re-renders)
  const s1Same = transitionBasicSubtitleFadeState(s1, {
    enabled: true,
    contextKey: 'file1:track1:basic-text',
    activeCues: [{ ...cueA }],
  });
  assert.equal(s1Same, s1);

  // Back-to-back cue A -> cue B stays visible without flashing to hidden
  const s2 = transitionBasicSubtitleFadeState(s1, {
    enabled: true,
    contextKey: 'file1:track1:basic-text',
    activeCues: [cueB],
  });
  assert.equal(s2.phase, 'visible');
  assert.deepEqual(s2.renderedCues, [cueB]);

  // Cue B -> silence enters exiting phase while retaining cue B for CSS fade-out
  const s3 = transitionBasicSubtitleFadeState(s2, {
    enabled: true,
    contextKey: 'file1:track1:basic-text',
    activeCues: [],
  });
  assert.equal(s3.phase, 'exiting');
  assert.deepEqual(s3.renderedCues, [cueB]);

  // Interrupting fade-out with cue C immediately resumes visible state with cue C
  const s3Interrupted = transitionBasicSubtitleFadeState(s3, {
    enabled: true,
    contextKey: 'file1:track1:basic-text',
    activeCues: [cueC],
  });
  assert.equal(s3Interrupted.phase, 'visible');
  assert.deepEqual(s3Interrupted.renderedCues, [cueC]);

  // Completing fade-out clears retained cues cleanly
  const s4 = completeBasicSubtitleFadeOut(s3);
  assert.equal(s4.phase, 'hidden');
  assert.equal(s4.renderedCues.length, 0);

  // Switching track/file context with empty cues clears immediately (never ghosts previous track)
  const sTrackSwitch = transitionBasicSubtitleFadeState(s2, {
    enabled: true,
    contextKey: 'file1:track2:basic-text',
    activeCues: [],
  });
  assert.equal(sTrackSwitch.phase, 'hidden');
  assert.equal(sTrackSwitch.renderedCues.length, 0);

  // Disabling overlay (e.g. subtitles off, libass-wasm, or mini-player) clears immediately
  const sDisabled = transitionBasicSubtitleFadeState(s2, {
    enabled: false,
    contextKey: 'file1:track1:basic-text',
    activeCues: [cueB],
  });
  assert.equal(sDisabled.phase, 'hidden');
  assert.equal(sDisabled.renderedCues.length, 0);
});

test('episode quick search supports flexible episode/season numbers, status keywords, and safe highlight segments', () => {
  const mkFile = (name: string) => new File(['video'], name, { type: 'video/mp4' });
  const queue = buildSortedEpisodeQueue([
    { file: mkFile('Skyline_S01E01_First_Flight.mp4'), relativePath: 'Skyline/Season 01/Skyline_S01E01_First_Flight.mp4' },
    { file: mkFile('Skyline_S01E02_Cloud_Piercer.mp4'), relativePath: 'Skyline/Season 01/Skyline_S01E02_Cloud_Piercer.mp4' },
    { file: mkFile('Skyline_S02E01_Starlight.mp4'), relativePath: 'Skyline/Season 02/Skyline_S02E01_Starlight.mp4' },
    { file: mkFile('Skyline_OVA01_Bonus_Reel.mp4'), relativePath: 'Skyline/Skyline_OVA01_Bonus_Reel.mp4' },
    { file: mkFile('Behind_The_Scenes.mp4'), relativePath: 'Skyline/Behind_The_Scenes.mp4' },
  ]);

  // Assign deterministic fileIds so resumeMap matching can be tested
  const withIds = queue.map((ep, idx) => ({ ...ep, fileId: `file-${idx}` }));
  const grouped = groupEpisodesBySeason(withIds);

  const resumeMap = {
    'file-0': {
      fileId: 'file-0',
      fileName: withIds[0].fileName,
      fileSize: 1000,
      positionSec: 1400,
      durationSec: 1440,
      updatedAt: 1000,
      completed: true,
    },
    'file-1': {
      fileId: 'file-1',
      fileName: withIds[1].fileName,
      fileSize: 1000,
      positionSec: 320,
      durationSec: 1440,
      updatedAt: 2000,
      completed: false,
    },
  };

  // Flexible episode number shorthand (unpadded, padded, #, ep, episode)
  for (const q of ['e2', 'e02', 'ep2', 'ep02', 'ep 2', '#2', 'episode 2']) {
    const res = filterEpisodeGroupsByQuery(grouped.groups, q);
    assert.equal(res.length, 1, `expected 1 season group for "${q}"`);
    assert.equal(res[0].items.length, 1, `expected 1 episode for "${q}"`);
    assert.equal(res[0].items[0].item.episode, 2);
  }

  // Flexible season+episode shorthand (s2e1, 2x1, 2x01, s02 e01)
  for (const q of ['s2e1', 's02e1', '2x1', '2x01', 's2 e1', 'season 2']) {
    const res = filterEpisodeGroupsByQuery(grouped.groups, q);
    assert.equal(res.length, 1, `expected 1 group for "${q}"`);
    assert.equal(res[0].items[0].item.season, 2);
    assert.equal(res[0].items[0].item.episode, 1);
  }

  // Specials shorthand (sp1 / special)
  const spRes = filterEpisodeGroupsByQuery(grouped.groups, 'sp1');
  assert.equal(spRes.length, 1);
  assert.equal(spRes[0].items[0].item.isSpecial, true);

  // Unnumbered item matches its 1-based queue position (#5)
  const unnumberedPos = withIds.findIndex((ep) => ep.fileName === 'Behind_The_Scenes.mp4') + 1;
  const posRes = filterEpisodeGroupsByQuery(grouped.groups, `#${unnumberedPos}`);
  assert.ok(posRes.some((g) => g.items.some((entry) => entry.item.fileName === 'Behind_The_Scenes.mp4')));

  // Status keywords via optional context
  const playingRes = filterEpisodeGroupsByQuery(grouped.groups, 'playing', { resumeMap, currentIndex: 1 });
  assert.equal(playingRes.reduce((sum, g) => sum + g.items.length, 0), 1);
  assert.equal(playingRes[0].items[0].queueIndex, 1);

  const watchedRes = filterEpisodeGroupsByQuery(grouped.groups, 'watched', { resumeMap, currentIndex: 1 });
  assert.equal(watchedRes.reduce((sum, g) => sum + g.items.length, 0), 1);
  assert.equal(watchedRes[0].items[0].queueIndex, 0);

  const resumeRes = filterEpisodeGroupsByQuery(grouped.groups, 'resume', { resumeMap, currentIndex: 2 });
  assert.equal(resumeRes.reduce((sum, g) => sum + g.items.length, 0), 1);
  assert.equal(resumeRes[0].items[0].queueIndex, 1);

  // Safe highlight segment splitting
  assert.deepEqual(splitEpisodeMatchSegments('Cloud Piercer', ''), [
    { text: 'Cloud Piercer', matched: false },
  ]);
  assert.deepEqual(splitEpisodeMatchSegments('Cloud Piercer', 'cloud'), [
    { text: 'Cloud', matched: true },
    { text: ' Piercer', matched: false },
  ]);
  // Overlapping & multi-token matches merge cleanly and strip leading #
  assert.deepEqual(splitEpisodeMatchSegments('Episode 02: Cloud Piercer', '#02 pier piercer'), [
    { text: 'Episode ', matched: false },
    { text: '02', matched: true },
    { text: ': Cloud ', matched: false },
    { text: 'Piercer', matched: true },
  ]);
  assert.deepEqual(splitEpisodeMatchSegments('First Flight', 'zzz'), [
    { text: 'First Flight', matched: false },
  ]);
});

test('bookmark import parses exported JSON & RFC-4180 CSV round-trips, rejects malformed input, and merges without duplicates', () => {
  // Timestamp parsing across numbers, numeric strings, MM:SS, HH:MM:SS, and invalid values
  assert.equal(parseBookmarkTimestampToSec(42.5), 42.5);
  assert.equal(parseBookmarkTimestampToSec('91.25'), 91.25);
  assert.equal(parseBookmarkTimestampToSec('01:30'), 90);
  assert.equal(parseBookmarkTimestampToSec('1:02:05.5'), 3725.5);
  assert.equal(parseBookmarkTimestampToSec(-5), null);
  assert.equal(parseBookmarkTimestampToSec('not-a-time'), null);
  assert.equal(parseBookmarkTimestampToSec(''), null);

  const sourceBookmarks: VideoBookmark[] = [
    {
      id: 'bm-1',
      fileId: 'orig-file',
      fileName: 'Episode_01.mkv',
      timeSec: 12.5,
      label: 'Opening "Sakuga", Part 1',
      tags: ['sakuga', 'ost'],
      note: 'Key animation cut\nwith **bold** and "quotes", wow',
      createdAt: 1700000000000,
    },
    {
      id: 'bm-2',
      fileId: 'orig-file',
      fileName: 'Episode_01.mkv',
      timeSec: 84,
      label: 'Cliffhanger',
      tags: ['plot'],
      note: 'Remember this detail',
      createdAt: 1700000005000,
    },
  ];

  // JSON export -> import round-trip
  const exportedJson = exportBookmarksToJson('Episode_01.mkv', sourceBookmarks, 1700000010000);
  const parsedJson = parseBookmarksImportContent(exportedJson, 'Episode_01-bookmarks.json');
  assert.equal(parsedJson.error, undefined);
  assert.equal(parsedJson.format, 'json');
  assert.equal(parsedJson.items.length, 2);
  assert.equal(parsedJson.items[0].timeSec, 12.5);
  assert.equal(parsedJson.items[0].label, 'Opening "Sakuga", Part 1');
  assert.deepEqual(parsedJson.items[0].tags, ['sakuga', 'ost']);
  assert.equal(parsedJson.items[0].note, 'Key animation cut\nwith **bold** and "quotes", wow');

  // RFC-4180 CSV export -> import round-trip (including commas, escaped quotes, multiline notes)
  const exportedCsv = exportBookmarksToCsv('Episode_01.mkv', sourceBookmarks);
  const csvRows = parseCsvRecords(exportedCsv);
  assert.equal(csvRows.length, 3); // header + 2 rows
  const parsedCsv = parseBookmarksImportContent(exportedCsv, 'Episode_01-bookmarks.csv');
  assert.equal(parsedCsv.error, undefined);
  assert.equal(parsedCsv.format, 'csv');
  assert.equal(parsedCsv.items.length, 2);
  assert.equal(parsedCsv.items[0].timeSec, 12.5);
  assert.equal(parsedCsv.items[0].label, 'Opening "Sakuga", Part 1');
  assert.deepEqual(parsedCsv.items[0].tags, ['sakuga', 'ost']);
  assert.equal(parsedCsv.items[0].note, 'Key animation cut\nwith **bold** and "quotes", wow');
  assert.equal(parsedCsv.items[1].timeSec, 84);

  // Bare JSON array with formatted timestamps works too
  const bareParsed = parseBookmarksImportContent(
    JSON.stringify([{ timestamp: '02:05', title: 'Finale', tags: 'favorite, ending' }])
  );
  assert.equal(bareParsed.error, undefined);
  assert.equal(bareParsed.items.length, 1);
  assert.equal(bareParsed.items[0].timeSec, 125);
  assert.equal(bareParsed.items[0].label, 'Finale');
  assert.deepEqual(bareParsed.items[0].tags, ['favorite', 'ending']);

  // Malformed / empty files return descriptive errors
  assert.ok(parseBookmarksImportContent('', 'empty.json').error);
  assert.ok(parseBookmarksImportContent('{not-valid-json', 'broken.json').error);
  assert.ok(parseBookmarksImportContent('{"foo":"bar"}', 'wrong.json').error);
  assert.ok(parseBookmarksImportContent('timestamp,label\ninvalid,NoTime', 'bad.csv').error);

  // Merge clamps timestamps to video duration and deduplicates bookmarks within 1.0s
  const initialMap = upsertBookmarkForFile({}, {
    fileId: 'target-file',
    fileName: 'Target.webm',
    timeSec: 12.2,
    label: 'Old Label',
    tags: ['existing'],
    now: 1000,
  }).nextMap;

  const merged = mergeImportedBookmarksForFile(initialMap, {
    fileId: 'target-file',
    fileName: 'Target.webm',
    items: [
      ...parsedJson.items,
      { timeSec: 999, label: 'Beyond End' }, // should clamp to duration (100s)
    ],
    maxDurationSec: 100,
    now: 5000,
  });

  // 12.5s updates existing 12.2s bookmark (within 1.0s); 84s and clamped 100s are added
  assert.equal(merged.updatedCount, 1);
  assert.equal(merged.addedCount, 2);
  const resultList = merged.nextMap['target-file'];
  assert.equal(resultList.length, 3);
  assert.deepEqual(
    resultList.map((b) => b.timeSec),
    [12.5, 84, 100]
  );
  // Existing tag preserved and merged with imported tags
  assert.deepEqual(resultList[0].tags, ['existing', 'sakuga', 'ost']);
  assert.equal(resultList[2].label, 'Beyond End');
});

test('sleepTimerLogic quick-settings supports custom durations, live +/- adjustments, shutdown actions, countdown, and progress', () => {
  assert.equal(clampSleepMinutes(0), 1);
  assert.equal(clampSleepMinutes(999), 360);
  assert.equal(clampSleepMinutes(25.4), 25);
  assert.equal(normalizeSleepAction('stop-home'), 'stop-home');
  assert.equal(normalizeSleepAction(undefined), 'pause');

  const t0 = 1_700_000_000_000;
  const timed = createTimedSleepTimer(25, t0, { action: 'stop-home', fadeAudio: false });
  assert.equal(timed.mode, 'timed');
  assert.equal(timed.presetMinutes, 25);
  assert.equal(timed.totalDurationSec, 1500);
  assert.equal(timed.action, 'stop-home');
  assert.equal(timed.fadeAudio, false);
  assert.equal(formatSleepTimerCountdown(timed, t0), '25:00');
  assert.equal(formatSleepTimerCountdown(timed, t0 + 62_000), '23:58');
  assert.equal(getSleepTimerProgress(timed, t0), 1);
  assert.equal(getSleepTimerProgress(timed, t0 + 750_000), 0.5);
  assert.ok(formatSleepTriggerClockTime(timed, 'en-US') !== null);

  // +5m extension preserves action/fadeAudio and updates totalDurationSec smoothly
  const extended = adjustSleepTimerMinutes(timed, 5, t0 + 60_000);
  assert.equal(extended.action, 'stop-home');
  assert.equal(extended.fadeAudio, false);
  assert.equal(getSleepTimerRemainingSec(extended, t0 + 60_000), 29 * 60);
  assert.equal(extended.totalDurationSec, 29 * 60);

  // Subtracting past 1m clamps safely to 60 seconds (never immediately kills playback)
  const clampedLow = adjustSleepTimerMinutes(timed, -100, t0);
  assert.equal(getSleepTimerRemainingSec(clampedLow, t0), 60);
  assert.equal(formatSleepTimerCountdown(clampedLow, t0), '01:00');

  // Hours formatting for >= 60m
  const longTimer = createTimedSleepTimer(75, t0);
  assert.equal(formatSleepTimerCountdown(longTimer, t0), '1:15:00');

  // Updating options preserves active countdown / end-of-episode state
  const updated = updateSleepTimerOptions(timed, { action: 'pause', fadeAudio: true });
  assert.equal(updated.mode, 'timed');
  assert.equal(updated.targetEpochMs, timed.targetEpochMs);
  assert.equal(updated.action, 'pause');
  assert.equal(updated.fadeAudio, true);

  const epTimer = createEndOfEpisodeSleepTimer({ action: 'stop-home' });
  assert.equal(formatSleepTimerCountdown(epTimer, t0), 'End of episode');
  assert.equal(getSleepTimerProgress(epTimer, t0), null);
  assert.equal(formatSleepTriggerClockTime(epTimer), null);
  assert.equal(adjustSleepTimerMinutes(epTimer, 5, t0), epTimer);

  const off = createOffSleepTimer({ action: 'stop-home', fadeAudio: false });
  assert.equal(formatSleepTimerCountdown(off, t0), 'Off');
  assert.equal(off.action, 'stop-home');
  assert.equal(off.fadeAudio, false);
});

test('full-window and mini-player stage transitions use critically damped springs and clean reduced-motion fallbacks', () => {
  // Critically damped springs for full-window, mini-player border/layout, and idle backdrop (zeta in [0.92, 1.04])
  for (const spring of [
    FULL_WINDOW_STAGE_SPRING,
    MINI_PLAYER_LAYOUT_SPRING,
    MINI_PLAYER_BORDER_SPRING,
    IDLE_BACKDROP_SPRING,
  ]) {
    assert.equal(spring.type, 'spring');
    const zeta = spring.damping / (2 * Math.sqrt(spring.stiffness * spring.mass));
    assert.ok(zeta >= 0.92 && zeta <= 1.04, `Expected critically damped stage spring, got ${zeta}`);
  }

  assert.equal(resolvePlayerStageMode({ isMiniPlayer: false, isFullWindow: false }), 'standard');
  assert.equal(resolvePlayerStageMode({ isMiniPlayer: false, isFullWindow: true }), 'full-window');
  assert.equal(resolvePlayerStageMode({ isMiniPlayer: false, isFullWindow: false, isFullscreen: true }), 'full-window');
  assert.equal(resolvePlayerStageMode({ isMiniPlayer: true, isFullWindow: true }), 'mini-player');

  // Stage shell animates borderRadius and boxShadow via calibrated springs in normal motion
  const miniSpec = getStageModeShellMotionSpec('mini-player', false);
  assert.equal(miniSpec.animate.borderRadius, 16);
  assert.equal(miniSpec.transition.layout.type, 'spring');
  assert.equal(miniSpec.transition.borderRadius.type, 'spring');

  const fullWinSpec = getStageModeShellMotionSpec('full-window', false);
  assert.equal(fullWinSpec.animate.borderRadius, 0);
  assert.equal(fullWinSpec.transition.layout, FULL_WINDOW_STAGE_SPRING);

  // Reduced motion switches all stage transitions to crisp 80ms tweens
  const reducedSpec = getStageModeShellMotionSpec('mini-player', true);
  assert.equal(reducedSpec.transition.layout.type, 'tween');
  assert.equal(reducedSpec.transition.borderRadius.type, 'tween');
  assert.equal(getFullWindowStageTransition(true).type, 'tween');
  assert.equal(getFullWindowStageTransition(false), FULL_WINDOW_STAGE_SPRING);

  // Full-window scale impulse gently breathes on enter/exit and stays neutral when idle, mini-player, or reduced motion
  assert.equal(getFullWindowScaleImpulse(false, true, { isIdle: false, isMiniPlayer: false }), 0.976);
  assert.equal(getFullWindowScaleImpulse(true, false, { isIdle: false, isMiniPlayer: false }), 1.016);
  assert.equal(getFullWindowScaleImpulse(false, false, { isIdle: false, isMiniPlayer: false }), 1);
  assert.equal(getFullWindowScaleImpulse(false, true, { isIdle: false, isMiniPlayer: false, reducedMotion: true }), 1);
  assert.equal(getFullWindowScaleImpulse(false, true, { isIdle: true, isMiniPlayer: false }), 1);
  assert.equal(getFullWindowScaleImpulse(false, true, { isIdle: false, isMiniPlayer: true }), 1);

  // Idle backdrop motion coordinates enter & exit behind mini-player
  const backdropMini = getIdleBackdropMotionSpec(true, false);
  assert.equal(backdropMini.initial.opacity, 0);
  assert.ok(backdropMini.initial.scale < 1);
  assert.equal(backdropMini.transition.scale, IDLE_BACKDROP_SPRING);
  assert.equal(backdropMini.exit.opacity, 0);

  const backdropReduced = getIdleBackdropMotionSpec(true, true);
  assert.equal(backdropReduced.initial.scale, 1);
  assert.equal(backdropReduced.transition.scale.type, 'tween');
});

test('subtitleLogic exports synced SRT & WebVTT with signed offsets, clamping, speakers, and sanitized filenames', () => {
  assert.equal(formatSrtTimestamp(3661.234), '01:01:01,234');
  assert.equal(formatVttTimestamp(65.5), '00:01:05.500');
  assert.equal(formatSrtTimestamp(-5), '00:00:00,000');

  const cues = [
    { id: 'c0', index: 0, start: 0.2, end: 0.8, text: 'Early intro cue' },
    { id: 'c1', index: 1, start: 1.0, end: 4.5, text: 'Line one\nLine two', speaker: 'Frieren' },
    { id: 'c2', index: 2, start: 10.0, end: 13.25, text: 'Later line' },
  ];

  // Positive +500ms shift
  const srtPlus = exportCuesToSrt(cues, 0.5);
  assert.ok(srtPlus.includes('1\n00:00:00,700 --> 00:00:01,300\nEarly intro cue'));
  assert.ok(srtPlus.includes('2\n00:00:01,500 --> 00:00:05,000\nLine one\nLine two'));
  assert.ok(srtPlus.includes('3\n00:00:10,500 --> 00:00:13,750\nLater line'));

  // Negative -1.5s shift drops cue ending before 0s and clamps overlapping cue cleanly at 0s
  const vttMinus = exportCuesToVtt(cues, -1.5);
  assert.ok(vttMinus.startsWith('WEBVTT\n\n'));
  assert.ok(!vttMinus.includes('Early intro cue'));
  assert.ok(vttMinus.includes('00:00:00.000 --> 00:00:03.000\n<v Frieren>Line one\nLine two'));
  assert.ok(vttMinus.includes('00:00:08.500 --> 00:00:11.750\nLater line'));

  // Round-trip re-parsing exported SRT preserves shifted cues accurately
  const reparsed = parseSrtOrVttToCues(srtPlus);
  assert.equal(reparsed.length, 3);
  assert.ok(Math.abs(reparsed[1].start - 1.5) < 0.01);
  assert.equal(reparsed[1].text, 'Line one\nLine two');

  // Filename builder sanitizes video/track names and appends offset tag only when shifted
  assert.equal(
    buildSubtitleExportFilename('English (External SRT)', 'Episode 01 [1080p].mkv', 'srt', 0),
    'Episode-01-1080p.srt'
  );
  assert.equal(
    buildSubtitleExportFilename('English', 'Episode 01.mkv', 'srt', 650),
    'Episode-01.synced-plus650ms.srt'
  );
  assert.equal(
    buildSubtitleExportFilename('English', 'Episode 01.mkv', 'vtt', -1200),
    'Episode-01.synced-minus1200ms.vtt'
  );
});

test('parseTimestampJumpInput supports absolute clocks, natural units, relative offsets, percentages, clamping, and KeyG shortcut', () => {
  // Absolute clocks
  const abs1 = parseTimestampJumpInput('14:32', 100, 3600);
  assert.equal(abs1.ok, true);
  if (abs1.ok) {
    assert.equal(abs1.targetSec, 872);
    assert.equal(abs1.mode, 'absolute');
    assert.equal(abs1.clamped, false);
  }

  const abs2 = parseTimestampJumpInput('1:05:10.5', 0, 5000);
  assert.equal(abs2.ok, true);
  if (abs2.ok) assert.equal(abs2.targetSec, 3910.5);

  // Natural duration units
  const nat = parseTimestampJumpInput('1h 2m 30s', 0, 5000);
  assert.equal(nat.ok, true);
  if (nat.ok) assert.equal(nat.targetSec, 3750);

  // Relative offsets
  const relPlus = parseTimestampJumpInput('+30', 100, 300);
  assert.equal(relPlus.ok, true);
  if (relPlus.ok) {
    assert.equal(relPlus.targetSec, 130);
    assert.equal(relPlus.mode, 'relative');
  }

  const relMinusClamp = parseTimestampJumpInput('-5m', 40, 300);
  assert.equal(relMinusClamp.ok, true);
  if (relMinusClamp.ok) {
    assert.equal(relMinusClamp.targetSec, 0);
    assert.equal(relMinusClamp.clamped, true);
  }

  // Percentage jump
  const pct = parseTimestampJumpInput('50%', 10, 240);
  assert.equal(pct.ok, true);
  if (pct.ok) {
    assert.equal(pct.targetSec, 120);
    assert.equal(pct.mode, 'percent');
  }

  // Invalid inputs
  assert.equal(parseTimestampJumpInput('', 0, 100).ok, false);
  assert.equal(parseTimestampJumpInput('abc', 0, 100).ok, false);
  assert.equal(parseTimestampJumpInput('50%', 0, 0).ok, false);

  // Shortcut registration is conflict-free and gototime popover never recesses the stage
  const defaults = createDefaultShortcuts();
  assert.equal(defaults.goToTime, 'KeyG');
  assert.equal(formatBindingLabel(defaults.goToTime), 'G');
  assert.equal(findShortcutConflicts(defaults, 'goToTime', 'KeyG').length, 0);
  assert.equal(classifyActiveMenuSurface('gototime'), 'none');
});

test('profileBackupLogic exports OAuth-free profile JSON, strips large thumbnails, validates safely, and restores custom presets & bookmarks', () => {
  const basePrefs = createDefaultPreferences();
  basePrefs.audio.volumeBoostPct = 145;
  basePrefs.audio.loudnessMode = 'night';
  basePrefs.video.anime4kMode = 'A+A';
  basePrefs.video.customPresets = [
    {
      schemaVersion: 2,
      id: 'preset-1',
      name: 'Late Night Anime',
      shaderMode: 'A',
      shaderQuality: 'high',
      color: { brightness: 0.94, contrast: 1.06, saturation: 1.1, gamma: 1.02, warmth: 6, hue: 0 },
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    },
  ];
  basePrefs.shortcuts = { ...basePrefs.shortcuts, goToTime: 'Shift+KeyG' };

  const bookmarks = {
    'file-1': [
      {
        id: 'bm-1',
        fileId: 'file-1',
        fileName: 'episode01.mkv',
        timeSec: 125.5,
        label: 'Opening sakuga',
        note: 'Clean **animation** cut',
        tags: ['sakuga', 'op'],
        createdAt: 1700000001000,
        thumbnailDataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
    ],
  };

  const exportedJson = exportPlayerProfileBackup(basePrefs, bookmarks, new Date('2026-12-14T12:00:00Z'));
  assert.ok(!exportedJson.includes('thumbnailDataUrl'), 'Backup must strip inline thumbnails for portability');
  assert.ok(!exportedJson.includes('accessToken'), 'Backup must never include OAuth tokens');
  assert.equal(
    buildProfileBackupFilename(new Date(2026, 11, 14)),
    'heavenly-player-profile-2026-12-14.json'
  );

  const restored = parsePlayerProfileBackup(exportedJson);
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.preferences.audio.volumeBoostPct, 145);
    assert.equal(restored.preferences.audio.loudnessMode, 'night');
    assert.equal(restored.preferences.video.anime4kMode, 'A+A');
    assert.equal(restored.preferences.shortcuts.goToTime, 'Shift+KeyG');
    assert.equal(restored.customPresetsCount, 1);
    assert.equal(restored.bookmarksCount, 1);
    assert.equal(restored.reboundShortcutsCount, 1);
    assert.equal(restored.bookmarksByFile['file-1'][0].label, 'Opening sakuga');
  }

  // Malformed or invalid payloads are rejected cleanly
  assert.equal(parsePlayerProfileBackup('').ok, false);
  assert.equal(parsePlayerProfileBackup('{not json').ok, false);
  assert.equal(parsePlayerProfileBackup('[]').ok, false);
  assert.equal(parsePlayerProfileBackup(JSON.stringify({ app: 'Heavenly Player' })).ok, false);
});

test('getEpisodeItemMotionSpec provides capped staggered entrance springs, smooth list/grid hover lifts, and reduced-motion fallbacks', () => {
  const list0 = getEpisodeItemMotionSpec('list', 0, false);
  const list1 = getEpisodeItemMotionSpec('list', 1, false);
  const list25 = getEpisodeItemMotionSpec('list', 25, false);
  const listCap = getEpisodeItemMotionSpec('list', MAX_EPISODE_STAGGER_ITEMS - 1, false);

  assert.ok(list1.delaySec > list0.delaySec, 'List stagger delay must increase monotonically');
  assert.equal(list25.delaySec, listCap.delaySec, 'Long episode queues must cap stagger delay');
  assert.equal(list0.transition.y.type, 'spring');
  assert.equal(list0.transition.y.stiffness, EPISODE_ITEM_ENTRANCE_SPRING.stiffness);
  assert.equal(list0.whileHover?.transition, EPISODE_ITEM_HOVER_SPRING);
  assert.ok((list0.whileHover?.x ?? 0) > 0 && (list0.whileHover?.y ?? 0) < 0);
  assert.ok((list0.whileTap?.scale ?? 1) < 1);

  const grid0 = getEpisodeItemMotionSpec('grid', 0, false);
  const grid2 = getEpisodeItemMotionSpec('grid', 2, false);
  assert.ok(grid2.delaySec > grid0.delaySec, 'Grid stagger delay must increase monotonically');
  assert.ok((grid0.whileHover?.y ?? 0) <= -2 && (grid0.whileHover?.scale ?? 1) > 1.01);
  assert.ok(grid0.initial.scale < list0.initial.scale, 'Grid cards should settle from subtle depth scale');

  // Reduced motion eliminates spatial travel, stagger delay, and hover scale
  const reduced = getEpisodeItemMotionSpec('grid', 5, true);
  assert.equal(reduced.delaySec, 0);
  assert.equal(reduced.initial.x, 0);
  assert.equal(reduced.initial.y, 0);
  assert.equal(reduced.initial.scale, 1);
  assert.equal(reduced.whileHover, undefined);
  assert.equal(reduced.whileTap, undefined);
  assert.equal(reduced.transition.opacity.type, 'tween');
});

test('toggleEpisodeWatchedRecord marks episodes watched and unwatched while preserving poster thumbnails and duration', () => {
  const ep = { fileId: 'ep-02', fileName: 'Show - S01E02.mkv', fileSize: 450_000_000 };

  // Mark an unseen episode as watched
  const first = toggleEpisodeWatchedRecord(undefined, ep, 1700000100000);
  assert.equal(first.markedWatched, true);
  assert.equal(first.nextRecord.completed, true);
  assert.equal(first.nextRecord.fileId, 'ep-02');
  assert.equal(first.nextRecord.updatedAt, 1700000100000);

  // Mark an in-progress episode (with duration & thumbnail) as watched
  const inProgress: ResumeRecord = {
    fileId: 'ep-02',
    fileName: 'Show - S01E02.mkv',
    fileSize: 450_000_000,
    positionSec: 412,
    durationSec: 1440,
    completed: false,
    updatedAt: 1700000050000,
    thumbnailDataUrl: 'data:image/jpeg;base64,abc123',
  };
  const marked = toggleEpisodeWatchedRecord(inProgress, ep, 1700000200000);
  assert.equal(marked.markedWatched, true);
  assert.equal(marked.nextRecord.completed, true);
  assert.equal(marked.nextRecord.positionSec, 1440);
  assert.equal(marked.nextRecord.thumbnailDataUrl, 'data:image/jpeg;base64,abc123');

  // Toggle back to unwatched — resets position to 0 while retaining duration & poster
  const unmarked = toggleEpisodeWatchedRecord(marked.nextRecord, ep, 1700000300000);
  assert.equal(unmarked.markedWatched, false);
  assert.equal(unmarked.nextRecord.completed, false);
  assert.equal(unmarked.nextRecord.positionSec, 0);
  assert.equal(unmarked.nextRecord.durationSec, 1440);
  assert.equal(unmarked.nextRecord.thumbnailDataUrl, 'data:image/jpeg;base64,abc123');
});

test('bookmarkLogic resolveBookmarkStepTarget & findActiveBookmarkId step accurately without stalling and preserve shortcut conflict safety', () => {
  const mkBm = (id: string, timeSec: number, label: string): VideoBookmark => ({
    id,
    fileId: 'f1',
    fileName: 'ep01.mkv',
    timeSec,
    label,
    createdAt: 1000 + timeSec,
  });

  // Intentionally unsorted input to verify chronological normalization
  const bookmarks = [mkBm('b3', 180, 'Outro'), mkBm('b1', 12, 'Cold Open'), mkBm('b2', 75, 'Sakuga Cut')];

  // Empty & invalid input safety
  assert.equal(resolveBookmarkStepTarget([], 10, 'next'), null);
  assert.equal(resolveBookmarkStepTarget(bookmarks, Number.NaN, 'prev'), null);
  assert.equal(findActiveBookmarkId([], 10), null);

  // Next stepping across boundaries
  const n1 = resolveBookmarkStepTarget(bookmarks, 0, 'next');
  assert.equal(n1?.bookmark.id, 'b1');
  assert.equal(n1?.index, 0);
  assert.equal(n1?.total, 3);

  const n2 = resolveBookmarkStepTarget(bookmarks, 12.1, 'next');
  assert.equal(n2?.bookmark.id, 'b2');

  const nEnd = resolveBookmarkStepTarget(bookmarks, 180, 'next');
  assert.equal(nEnd, null);

  // Previous stepping crosses current bookmark cleanly instead of stalling at b2
  const p1 = resolveBookmarkStepTarget(bookmarks, 75.2, 'prev');
  assert.equal(p1?.bookmark.id, 'b1');
  assert.equal(p1?.index, 0);

  const p2 = resolveBookmarkStepTarget(bookmarks, 190, 'prev');
  assert.equal(p2?.bookmark.id, 'b3');

  const pStart = resolveBookmarkStepTarget(bookmarks, 12.3, 'prev');
  assert.equal(pStart, null);

  // Active bookmark detection within tolerance chooses closest
  assert.equal(findActiveBookmarkId(bookmarks, 75.4), 'b2');
  assert.equal(findActiveBookmarkId(bookmarks, 40), null);

  // Shortcut registration & migration conflict safety
  const defaults = createDefaultShortcuts();
  assert.equal(defaults.prevBookmark, 'Shift+BracketLeft');
  assert.equal(defaults.nextBookmark, 'Shift+BracketRight');
  assert.deepEqual(parseBindingKeycaps(defaults.prevBookmark), ['Shift', '[']);
  assert.deepEqual(parseBindingKeycaps(defaults.nextBookmark), ['Shift', ']']);
  assert.equal(findShortcutConflicts(defaults, 'prevBookmark', defaults.prevBookmark).length, 0);
  assert.equal(findShortcutConflicts(defaults, 'nextBookmark', defaults.nextBookmark).length, 0);

  const migratedConflict = mergeSavedShortcuts(defaults, {
    speedDown: 'Shift+BracketLeft',
  });
  assert.equal(migratedConflict.speedDown, 'Shift+BracketLeft');
  assert.equal(migratedConflict.prevBookmark, '');
  assert.equal(migratedConflict.nextBookmark, 'Shift+BracketRight');
});

test('folder sidecar subtitle pairing isolates seasons/directories, supports nested Subs folders, and collects subtitle handles', async () => {
  const mkFile = (name: string, size = 100) =>
    new File([new Uint8Array(Math.min(size, 16))], name, { lastModified: 1000 });

  const s1Ep1 = mkFile('01.mkv', 2000);
  const s1Ep1Ass = mkFile('01.ass', 120);
  const s1Ep1Srt = mkFile('01.en.srt', 90);
  const s2Ep1 = mkFile('01.mkv', 3000);
  const s2Ep1Srt = mkFile('01.srt', 80);
  const nestedSub = mkFile('02.ass', 140);
  const s1Ep2 = mkFile('02.mkv', 2100);

  const videoEntries = [
    { file: s1Ep1, relativePath: 'Show/Season 01/01.mkv' },
    { file: s1Ep2, relativePath: 'Show/Season 01/02.mkv' },
    { file: s2Ep1, relativePath: 'Show/Season 02/01.mkv' },
  ];
  const subtitleEntries = [
    { file: s1Ep1Srt, relativePath: 'Show/Season 01/01.en.srt' },
    { file: s1Ep1Ass, relativePath: 'Show/Season 01/01.ass' },
    { file: nestedSub, relativePath: 'Show/Season 01/Subs/02.ass' },
    { file: s2Ep1Srt, relativePath: 'Show/Season 02/01.srt' },
  ];

  const queue = buildSortedEpisodeQueue(videoEntries);
  const paired = resolveCompanionSubtitlesForFolder(queue, subtitleEntries);

  // Season 1 Ep 1 gets Season 1 ASS first then SRT, and NEVER gets Season 2 subtitles (even with same file size/mtime)
  assert.deepEqual(
    (paired.get(getLocalFileSidecarKey(s1Ep1, 'Show/Season 01/01.mkv')) ?? []).map((f) => f.name),
    ['01.ass', '01.en.srt']
  );

  // Season 1 Ep 2 pairs with nested `Subs/02.ass`
  assert.deepEqual(
    (paired.get(getLocalFileSidecarKey(s1Ep2, 'Show/Season 01/02.mkv')) ?? []).map((f) => f.name),
    ['02.ass']
  );

  // Season 2 Ep 1 gets only Season 2 SRT (no cross-contamination from Season 1 01.ass)
  assert.deepEqual(
    (paired.get(getLocalFileSidecarKey(s2Ep1, 'Show/Season 02/01.mkv')) ?? []).map((f) => f.name),
    ['01.srt']
  );

  // Directory handle media scanner returns both video entries and companion subtitle entries
  const mkFileHandle = (name: string, size: number) => ({
    kind: 'file' as const,
    name,
    getFile: async () => mkFile(name, size),
  });
  const mkDirHandle = (name: string, children: unknown[]) => ({
    kind: 'directory' as const,
    name,
    async *values() {
      for (const c of children) yield c;
    },
  });

  const root = mkDirHandle('Show', [
    mkDirHandle('Season 01', [
      mkFileHandle('01.mkv', 2000),
      mkFileHandle('01.ass', 120),
      mkDirHandle('Subs', [mkFileHandle('02.srt', 90)]),
    ]),
  ]);

  const scanned = await readFolderMediaEntriesFromDirectoryHandle(
    root as unknown as FileSystemDirectoryHandle
  );
  assert.deepEqual(
    scanned.videoEntries.map((e) => e.relativePath),
    ['Show/Season 01/01.mkv']
  );
  assert.deepEqual(
    scanned.subtitleEntries.map((e) => e.relativePath),
    ['Show/Season 01/01.ass', 'Show/Season 01/Subs/02.srt']
  );
});

test('animeEpisodePosterLogic sanitizes URLs, parses AniList/AniZip/Jikan payloads, prevents OVA collisions, and merges metadata', async () => {
  // URL sanitization upgrades http://, accepts https://, and rejects dangerous schemes
  assert.equal(
    sanitizeRemotePosterUrl('http://img1.ak.crunchyroll.com/thumb.jpg'),
    'https://img1.ak.crunchyroll.com/thumb.jpg'
  );
  assert.equal(
    sanitizeRemotePosterUrl('//s4.anilist.co/banner.jpg'),
    'https://s4.anilist.co/banner.jpg'
  );
  assert.equal(sanitizeRemotePosterUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeRemotePosterUrl('data:text/html,<script>'), null);
  assert.equal(sanitizeRemotePosterUrl(''), null);

  // Streaming episode title parsing handles varied formats and shields Ep 1/Ep 14 from OVAs/recaps
  assert.deepEqual(parseAniListStreamingEpisodeTitle("Episode 1 - The Journey's End"), {
    episodeNumber: 1,
    title: "The Journey's End",
    isFractional: false,
  });
  assert.deepEqual(parseAniListStreamingEpisodeTitle('Ep. 12: Final Duel'), {
    episodeNumber: 12,
    title: 'Final Duel',
    isFractional: false,
  });
  assert.deepEqual(parseAniListStreamingEpisodeTitle('S2 E03 - Northern Plateau'), {
    episodeNumber: 3,
    title: 'Northern Plateau',
    isFractional: false,
  });
  assert.deepEqual(parseAniListStreamingEpisodeTitle('Episode 14.5 - Recap Special'), {
    episodeNumber: null,
    title: 'Recap Special',
    isFractional: true,
  });
  assert.deepEqual(parseAniListStreamingEpisodeTitle('OVA 1 - Bonus Memory'), {
    episodeNumber: null,
    title: 'Bonus Memory',
    isFractional: false,
  });

  // Candidate selection favors TV series & season alignment for Season 2+
  const pickedS2 = pickBestAniListSearchCandidate(
    [
      { id: 1, format: 'MUSIC', title: { english: 'Frieren OP' }, streamingEpisodes: [] },
      {
        id: 2,
        format: 'TV',
        title: { english: 'Frieren: Beyond Journey’s End Season 2' },
        streamingEpisodes: [{ title: 'Episode 1 - Next Stage', thumbnail: 'https://cdn.example/s2e1.jpg' }],
      },
    ],
    2,
    'Frieren Season 2'
  );
  assert.equal(pickedS2?.id, 2);

  // Parse AniList Media + AniZip payloads and merge without losing Crunchyroll thumbs or AniZip gaps
  const alMeta = parseAniListMediaEpisodeMetadata(
    {
      id: 154587,
      idMal: 52991,
      title: { english: 'Frieren: Beyond Journey’s End', romaji: 'Sousou no Frieren' },
      bannerImage: 'https://s4.anilist.co/banner.jpg',
      coverImage: { large: 'https://s4.anilist.co/cover.jpg' },
      streamingEpisodes: [
        {
          title: "Episode 1 - The Journey's End",
          thumbnail: 'http://img1.ak.crunchyroll.com/ep1.jpg',
          site: 'Crunchyroll',
        },
        {
          title: 'Episode 1.5 - Recap',
          thumbnail: 'https://img1.ak.crunchyroll.com/recap.jpg',
          site: 'Crunchyroll',
        },
      ],
    },
    'search:frieren',
    1000
  );
  assert.ok(alMeta);
  assert.equal(alMeta.episodesByNumber[1].url, 'https://img1.ak.crunchyroll.com/ep1.jpg');
  assert.equal(alMeta.episodesByNumber[1].title, "The Journey's End");

  const aniZipMeta = parseAniZipEpisodeMetadata(
    {
      mappings: { anilist_id: 154587, mal_id: 52991 },
      episodes: {
        S1: { seasonNumber: 0, episodeNumber: 1, image: 'https://artworks.thetvdb.com/sp1.jpg' },
        '1': {
          seasonNumber: 1,
          episodeNumber: 1,
          image: 'https://artworks.thetvdb.com/ep1.jpg',
          title: { en: 'TVDB Alt Ep 1' },
        },
        '2': {
          seasonNumber: 1,
          episodeNumber: 2,
          image: 'https://artworks.thetvdb.com/ep2.jpg',
          title: { en: "It Didn't Have to Be Magic..." },
        },
      },
    },
    'search:frieren',
    1200
  );
  assert.ok(aniZipMeta);
  assert.equal(aniZipMeta.episodesByNumber[1].url, 'https://artworks.thetvdb.com/ep1.jpg');
  assert.equal(aniZipMeta.episodesByNumber[2].url, 'https://artworks.thetvdb.com/ep2.jpg');

  const merged = mergeSeriesEpisodeMetadata(alMeta, aniZipMeta);
  assert.ok(merged);
  assert.equal(merged.episodesByNumber[1].url, 'https://img1.ak.crunchyroll.com/ep1.jpg');
  assert.equal(merged.episodesByNumber[2].url, 'https://artworks.thetvdb.com/ep2.jpg');

  const jikanMeta = parseJikanEpisodeVideosMetadata(
    {
      data: [
        {
          mal_id: 3,
          title: 'Killing Magic',
          images: { jpg: { image_url: 'https://cdn.myanimelist.net/ep3.jpg' } },
        },
      ],
    },
    'mal:52991',
    52991,
    1300
  );
  assert.equal(jikanMeta?.episodesByNumber[3].url, 'https://cdn.myanimelist.net/ep3.jpg');

  // Show title extraction works for nested bare filenames & rejects generic placeholders
  const mkFile = (name: string) => new File(['video'], name, { type: 'video/mp4' });
  const nestedQueue = buildSortedEpisodeQueue([
    { file: mkFile('01.mkv'), relativePath: 'Frieren/Season 01/01.mkv' },
    { file: mkFile('02.mkv'), relativePath: 'Frieren/Season 01/02.mkv' },
    { file: mkFile('01.mkv'), relativePath: 'Frieren/Season 02/01.mkv' },
    { file: mkFile('OVA 01.mkv'), relativePath: 'Frieren/Specials/OVA 01.mkv' },
  ]);
  const grouped = groupEpisodesBySeason(nestedQueue);
  assert.equal(extractShowTitleFromEpisodeGroup(grouped.groups[0]), 'Frieren');

  const genericQueue = buildSortedEpisodeQueue([
    { file: mkFile('recording.mp4'), relativePath: 'recording.mp4' },
  ]);
  assert.equal(extractShowTitleFromEpisodeGroup(groupEpisodesBySeason(genericQueue).groups[0]), null);

  // Query spec isolates trackingByFile IDs to the season group they belong to
  const s1Ep1 = { ...grouped.groups[0].items[0].item, fileId: 'fid-s1e1' };
  const s1GroupWithId = {
    ...grouped.groups[0],
    items: [{ item: s1Ep1, queueIndex: 0 }, ...grouped.groups[0].items.slice(1)],
  };
  const trackingMap = {
    'fid-s1e1': {
      fileId: 'fid-s1e1',
      match: {
        title: 'Frieren: Beyond Journey’s End',
        anilistId: 154587,
        malId: 52991,
        episode: 1,
        season: 1,
        confirmedAt: 1000,
        source: 'manual' as const,
      },
      markedWatching: true,
      endPromptHandled: false,
      watchedConfirmed: false,
      providerResults: {},
    },
  };
  const specS1 = resolveGroupMetadataQuerySpec(s1GroupWithId, 'Frieren', trackingMap);
  const specS2 = resolveGroupMetadataQuerySpec(grouped.groups[1], 'Frieren', trackingMap);
  assert.equal(specS1?.anilistId, 154587);
  assert.equal(specS2?.anilistId, undefined);
  assert.equal(specS2?.searchTitle, 'Frieren Season 2');

  // Special episode OVA 01 never steals Episode 1 main series thumbnail; falls back to series banner
  const resolvedEp1 = resolveMetadataPosterForEpisode(s1Ep1, merged);
  const resolvedOva1 = resolveMetadataPosterForEpisode(grouped.groups[2].items[0].item, merged);
  assert.equal(resolvedEp1?.kind, 'episode');
  assert.equal(resolvedEp1?.url, 'https://img1.ak.crunchyroll.com/ep1.jpg');
  assert.equal(resolvedOva1?.kind, 'series');
  assert.equal(resolvedOva1?.url, 'https://s4.anilist.co/banner.jpg');

  // Failed URLs are skipped cleanly and priority respects episode > saved > sampled > series
  const failed = new Set<string>(['https://img1.ak.crunchyroll.com/ep1.jpg']);
  const afterFail = resolveMetadataPosterForEpisode(s1Ep1, merged, failed);
  assert.equal(afterFail?.url, 'https://s4.anilist.co/banner.jpg');
  assert.equal(
    resolveEpisodePosterUrl(
      s1Ep1,
      { 'fid-s1e1': { fileId: 'fid-s1e1', fileName: '01.mkv', fileSize: 5, positionSec: 5, durationSec: 100, updatedAt: 1, thumbnailDataUrl: 'data:image/jpeg;base64,SAVED' } },
      {},
      resolvedEp1
    ),
    'https://img1.ak.crunchyroll.com/ep1.jpg'
  );
  assert.equal(
    resolveEpisodePosterUrl(
      s1Ep1,
      { 'fid-s1e1': { fileId: 'fid-s1e1', fileName: '01.mkv', fileSize: 5, positionSec: 5, durationSec: 100, updatedAt: 1, thumbnailDataUrl: 'data:image/jpeg;base64,SAVED' } },
      {},
      afterFail
    ),
    'data:image/jpeg;base64,SAVED'
  );

  // Format card display & search filter leverage official metadata episode titles
  const formattedBare = formatEpisodeCardDisplay(
    grouped.groups[0].items[0],
    0,
    true,
    "The Journey's End"
  );
  assert.equal(formattedBare.title, "The Journey's End");
  const filteredByMeta = filterEpisodeGroupsByQuery(grouped.groups, 'journey', {
    metadataTitlesByEpisodeId: { [s1Ep1.id]: "The Journey's End" },
  });
  assert.equal(filteredByMeta.length, 1);
  assert.equal(filteredByMeta[0].items[0].item.id, s1Ep1.id);

  // AnimeEpisodePosterFetcher deduplicates concurrent lookups, merges AniList + AniZip, and handles 502 gracefully
  let calls = 0;
  const fetcher = new AnimeEpisodePosterFetcher({
    useStorage: false,
    fetchFn: async (input) => {
      calls += 1;
      const url = String(input);
      if (url.includes('graphql.anilist.co')) {
        return new Response(
          JSON.stringify({
            data: {
              Page: {
                media: [
                  {
                    id: 154587,
                    idMal: 52991,
                    format: 'TV',
                    title: { english: 'Frieren' },
                    bannerImage: 'https://s4.anilist.co/banner.jpg',
                    streamingEpisodes: [],
                  },
                ],
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('api.ani.zip')) {
        return new Response(
          JSON.stringify({
            mappings: { anilist_id: 154587, mal_id: 52991 },
            episodes: {
              '1': {
                seasonNumber: 1,
                episodeNumber: 1,
                image: 'https://artworks.thetvdb.com/ep1.jpg',
                title: { en: "The Journey's End" },
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response('Bad Gateway', { status: 502 });
    },
  });

  const querySpec = {
    groupKey: 'season:1',
    cacheKey: 'search:frieren',
    searchTitle: 'Frieren',
    seasonNumber: 1,
    isSpecials: false,
  };
  const [resA, resB] = await Promise.all([
    fetcher.fetchSeriesMetadata(querySpec),
    fetcher.fetchSeriesMetadata(querySpec),
  ]);
  assert.equal(resA?.episodesByNumber[1].url, 'https://artworks.thetvdb.com/ep1.jpg');
  assert.equal(resB?.episodesByNumber[1].title, "The Journey's End");
  assert.equal(calls, 2); // 1 AniList + 1 AniZip shared across both concurrent callers
});

test('storage loaders, thumbnail pruner, and episode poster resolver survive malformed persisted state', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const mockStore = new Map<string, string>([
    [
      'hp_prefs_v1',
      JSON.stringify({
        audio: null,
        subtitles: null,
        video: { color: null, anime4kMode: 'INVALID', episodesViewMode: 'grid' },
        gestures: null,
        shortcuts: 'corrupt',
        schoolMode: null,
      }),
    ],
    [
      'hp_files_v1',
      JSON.stringify({
        resume: {
          badNull: null,
          missingName: { fileId: 'x' },
          valid: { fileId: 'f1', fileName: 'Show - 01.mkv', positionSec: 42, durationSec: 1200, updatedAt: 10 },
        },
        subtitleOffsetsMs: { bad: 'nope', good: 150 },
        tracking: { broken: null, missingMatch: { fileId: 'f1' } },
        bookmarks: { f1: [null, { id: 'b1', fileId: 'f1', timeSec: 12, label: 'OP' }] },
        lastConfirmedAnime: {},
      }),
    ],
    ['hp_providers_v1', JSON.stringify({ anilist: null, mal: { enabled: true } })],
    [
      'hp_recent_folders_v1',
      JSON.stringify([null, {}, { id: 'folder-1', label: 'Frieren', fileCount: 12 }]),
    ],
  ]);

  try {
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => mockStore.get(k) ?? null,
        setItem: (k: string, v: string) => {
          mockStore.set(k, v);
        },
      },
    };

    const prefs = loadPreferences();
    assert.equal(prefs.video.anime4kMode, 'off');
    assert.equal(prefs.video.episodesViewMode, 'grid');
    assert.equal(createDefaultPreferences().audio.showAudioVisualizer, false);
    assert.equal(createDefaultPreferences().video.showMagnifierWidget, false);
    mockStore.set('hp_prefs_v1', JSON.stringify({
      video: { magnifierWidgetVisible: true }, audio: { visualizerEnabled: true },
    }));
    assert.equal(loadPreferences().video.showMagnifierWidget, false);
    assert.equal(loadPreferences().audio.showAudioVisualizer, false);
    mockStore.set('hp_prefs_v1', JSON.stringify({
      video: { showMagnifierWidget: true }, audio: { showAudioVisualizer: true },
    }));
    assert.equal(loadPreferences().video.showMagnifierWidget, true);
    assert.equal(loadPreferences().audio.showAudioVisualizer, true);
    assert.ok(Array.isArray(prefs.audio.eq.bands));

    const fileStore = loadPerFileStore();
    assert.deepEqual(Object.keys(fileStore.resume), ['valid']);
    assert.deepEqual(fileStore.subtitleOffsetsMs, { good: 150 });
    assert.deepEqual(fileStore.tracking, {});
    assert.equal(fileStore.lastConfirmedAnime, null);
    assert.equal(fileStore.bookmarks.f1?.length, 1);

    assert.equal(savePerFileStore(fileStore), true);

    const providers = loadProviders();
    assert.equal(providers.anilist.enabled, false);
    assert.equal(providers.mal.enabled, true);

    const folders = loadRecentFolders();
    assert.equal(folders.length, 1);
    assert.equal(folders[0].id, 'folder-1');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }

  // pruneResumeThumbnails safely drops null entries
  const prunedWithNull = pruneResumeThumbnails(
    {
      bad: null as unknown as ResumeRecord,
      ok: {
        fileId: 'ok',
        fileName: 'ok.mp4',
        fileSize: 10,
        positionSec: 5,
        durationSec: 100,
        updatedAt: 50,
      },
    },
    5
  );
  assert.deepEqual(Object.keys(prunedWithNull), ['ok']);

  // resolveGroupMetadataQuerySpec safely ignores malformed tracking records missing .match
  const spec = resolveGroupMetadataQuerySpec(
    {
      key: 'season:1',
      seasonNumber: 1,
      isSpecials: false,
      items: [
        {
          queueIndex: 0,
          item: {
            id: 'ep1',
            fileId: 'fid-1',
            file: new File([], 'Frieren - 01.mkv'),
            fileName: 'Frieren - 01.mkv',
            relativePath: 'Frieren - 01.mkv',
            fileSize: 0,
            displayLabel: 'Frieren — Ep 1',
            episodeBadge: 'Ep 1',
            season: 1,
            seasonLabel: null,
            episode: 1,
            isSpecial: false,
            confidentOrder: true,
          },
        },
      ],
    },
    'Frieren',
    { 'fid-1': { fileId: 'fid-1' } as unknown as FileTrackingRecord }
  );
  assert.equal(spec?.searchTitle, 'Frieren');
});



test('libass adjustments affect ordinary bottom dialogue only and never accumulate', () => {
  const header = [
    '[Script Info]', 'PlayResY: 720', '[V4+ Styles]', 'Format: Name,Fontsize,Alignment,MarginV',
    'Style: Default,40,2,35', 'Style: Sign,40,2,35', 'Style: Top,40,8,35',
    '[Events]', 'Format: Layer,Style,Name,MarginV,Effect,Text',
  ];
  const protectedCues = [
    'Dialogue: 0,Default,,0,,{\\pos(20,40)}Notice',
    'Dialogue: 0,Default,,0,,{\\move(0,1,4,6)}Store',
    'Dialogue: 0,Default,,0,,{\\an8}Location',
    'Dialogue: 0,Sign,,0,,Translated sign',
    'Dialogue: 0,Top,,0,,Top text',
    'Dialogue: 0,Default,,0,,{\\k80}Song',
  ];
  const input = [...header, 'Dialogue: 0,Default,,0,,Hello, world', ...protectedCues].join('\r\n');
  assert.equal(styleAssDialogue(input, DEFAULT_SUBTITLE_APPEARANCE), input);
  const adjusted = styleAssDialogue(input, { ...DEFAULT_SUBTITLE_APPEARANCE, fontScalePct: 125, position: 'raised' });
  assert.equal(adjusted, input.replace('0,,Hello', '89,,{\\fs50}Hello'));
  assert.ok(styleAssDialogue(input, { ...DEFAULT_SUBTITLE_APPEARANCE, position: 'low' }).includes('10,,Hello'));
});

test('Speech EQ preserves manual bands, normalization respects silence and user volume', () => {
  const eq = { bypass: false, preset: 'flat' as const, bands: [0, 0, 0, 0, 0] as [number, number, number, number, number] };
  assert.equal(speechBands(eq, 'off', 'off'), eq);
  assert.ok(speechBands(eq, 'strong', 'voice').bands[0] < 0);
  assert.ok(speechBands(eq, 'clear', 'off').bands[3] > speechBands(eq, 'light', 'off').bands[3]);
  assert.deepEqual(eq.bands, [0, 0, 0, 0, 0]);
  assert.equal(levelerGain(0, 1), 1);
  assert.equal(levelerGain(0.04, 0.5), levelerGain(0.08, 1));
  assert.ok(levelerGain(0.04, 1) > 1 && levelerGain(0.4, 1) < 1);
  for (const mode of ['leveler', 'drc', 'strong', 'voice'] as const) {
    assert.equal(computeMasterAudioBusParams(eq, 100, mode).loudnessMode, mode);
  }
});

test('MAL callback binds connector, client, redirect and one-time state before exchanging a code', async () => {
  const origin = 'https://player.example.org/';
  const config = { clientId: 'id', connectorUrl: 'https://connector.example.org', enabled: false, connected: false };
  const { pending } = buildMalAuth('id', config.connectorUrl, origin);
  assert.throws(() => buildMalAuth('id', 'http://other.example.org', origin));
  const callback = new URL(origin + '?code=sample&state=' + pending.state);
  await assert.rejects(completeMalAuth({ ...pending, state: 'wrong' }, config, callback));
  await assert.rejects(completeMalAuth({ ...pending, started: 0 }, config, callback));
  await assert.rejects(completeMalAuth(pending, { ...config, connectorUrl: 'https://other.example.org' }, callback));
  const oldFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, opts) => {
      assert.equal(url, config.connectorUrl + '/api/mal/token');
      assert.equal(JSON.parse(String(opts?.body)).code_verifier, pending.verifier);
      return Response.json({ access_token: 'mock', expires_in: 600 });
    };
    assert.equal((await completeMalAuth(pending, config, callback)).connected, true);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test('folder recovery checks contents beyond episode 60, handles renamed files and refuses mismatches', async () => {
  const original = new File(['episode'], 'Show - 12.mkv');
  const record = { fileName: original.name, fileSize: original.size, fileId: await computeFileFingerprint(original),
    positionSec: 302, durationSec: 1200, updatedAt: Date.now() };
  const impostor = new File(['another'], original.name);
  const renamed = new File(['episode'], 'Renamed.MKV');
  const subtitle = new File(['episode'], 'Show - 12.srt');
  const others = Array.from({ length: 80 }, (_, i) => new File(['x'], i + '.mkv'));
  assert.equal(await findResumeFile([...others, impostor, subtitle, renamed], record), renamed);
  assert.equal(await findResumeFile([impostor, subtitle], record), null);
  assert.equal(await findResumeFile([renamed, original], record), original);
  const controller = new AbortController();
  controller.abort();
  assert.equal(await findResumeFile([original], record, controller.signal), null);
});

test('reload checkpoints stay in the tab and expire without triggering reload loops', () => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  let entry: string | null = null;
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    setItem: (_: string, value: string) => { entry = value; },
    getItem: () => entry, removeItem: () => { entry = null; },
  } });
  try {
    const record = { sourceKind: 'file' as const, fileName: 'episode.mkv', fileSize: 1000, fileId: 'sample',
      positionSec: 302, durationSec: 1200, updatedAt: Date.now() };
    assert.equal(rememberReload(record), true);
    assert.deepEqual(readReload(), record);
    clearReload();
    assert.equal(readReload(), null);
    rememberReload({ ...record, updatedAt: Date.now() - 20 * 60_000 });
    assert.equal(readReload(), null);
    entry = '{broken';
    assert.equal(readReload(), null);
  } finally {
    if (old) Object.defineProperty(globalThis, 'sessionStorage', old);
    else Reflect.deleteProperty(globalThis, 'sessionStorage');
  }
});

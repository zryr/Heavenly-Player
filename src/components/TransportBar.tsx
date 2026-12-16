import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Bookmark,
  Captions,
  FolderOpen,
  Headphones,
  Keyboard,
  ListOrdered,
  ListVideo,
  Maximize,
  Minimize,
  Moon,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { SeekThumbnailSampler } from '../engine/seekThumbnailSampler';
import { findActiveChapter } from '../lib/chapterLogic';
import { formatTime } from '../lib/format';
import {
  BOOKMARK_MARKER_SPRING,
  getTransportBarMotionSpec,
} from '../lib/layoutTransitionLogic';
import {
  formatRemainingTime,
  getAbLoopPhase,
  type AbLoopState,
} from '../lib/playbackToolsLogic';
import { LOUDNESS_MODE_PRESETS } from '../lib/audioLogic';
import type {
  ActiveMenuId,
  AudioLoudnessMode,
  AutoSkipSuggestion,
  NormalizedChapter,
  PlaybackStatus,
  VideoBookmark,
} from '../types/player';
import { ChaptersDropdown } from './ChaptersDropdown';
import { GoToTimePopover } from './GoToTimePopover';
import { SeekBar } from './SeekBar';

interface TransportBarProps {
  visible: boolean;
  /** True when a full-width mobile bottom sheet covers the transport bar. */
  suppressed?: boolean;
  status: PlaybackStatus;
  currentTime: number;
  duration: number;
  bufferedRanges: Array<{ start: number; end: number }>;
  bookmarks: VideoBookmark[];
  recentlySavedBookmarkId?: string | null;
  bookmarkSavePulseKey?: number;
  chapters: NormalizedChapter[];
  abLoop?: AbLoopState;
  repeatVideo?: boolean;
  sleepTimerLabel?: string | null;
  autoSkipSuggestion?: AutoSkipSuggestion | null;
  thumbnailSampler?: SeekThumbnailSampler | null;
  videoWidth?: number;
  videoHeight?: number;
  volume: number;
  muted: boolean;
  volumeBoostPct?: number;
  loudnessMode?: AudioLoudnessMode;
  playbackRate: number;
  temporaryPlaybackRate: number | null;
  activeMenu: ActiveMenuId;
  subtitlesEnabled: boolean;
  isFullscreen: boolean;
  isFullWindow: boolean;
  isNativePiP: boolean;
  hasEpisodeQueue: boolean;
  episodeCount?: number;
  isTemporaryPlaylist?: boolean;
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  animeTrackerVisible: boolean;
  animeMatchSummary?: string | null;
  showTouchPanic: boolean;
  goToTimeShortcutLabel?: string;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onJumpToChapter: (chapter: NormalizedChapter) => void;
  onSkipCueJump: (targetSec: number, label: string) => void;
  onSkip: (deltaSec: number) => void;
  onPrevEpisode: () => void;
  onNextEpisode: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleMenu: (menu: ActiveMenuId) => void;
  onOpenSleepSettings?: () => void;
  onTogglePiPOrMini: () => void;
  onToggleFullscreen: () => void;
  onOpenFile: () => void;
  onPanic: () => void;
  onScrubStateChange: (scrubbing: boolean) => void;
  onHoverChange?: (hovered: boolean) => void;
  onFocusWithinChange?: (focused: boolean) => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  visible,
  suppressed = false,
  status,
  currentTime,
  duration,
  bufferedRanges,
  bookmarks,
  recentlySavedBookmarkId = null,
  bookmarkSavePulseKey = 0,
  chapters,
  abLoop,
  repeatVideo = false,
  sleepTimerLabel = null,
  autoSkipSuggestion = null,
  thumbnailSampler = null,
  videoWidth = 0,
  videoHeight = 0,
  volume,
  muted,
  volumeBoostPct = 100,
  loudnessMode = 'off',
  playbackRate,
  temporaryPlaybackRate,
  activeMenu,
  subtitlesEnabled,
  isFullscreen,
  isFullWindow,
  isNativePiP,
  hasEpisodeQueue,
  episodeCount = 0,
  isTemporaryPlaylist = false,
  hasPrevEpisode,
  hasNextEpisode,
  animeTrackerVisible,
  animeMatchSummary,
  showTouchPanic,
  goToTimeShortcutLabel = 'G',
  onTogglePlay,
  onSeek,
  onJumpToChapter,
  onSkipCueJump,
  onSkip,
  onPrevEpisode,
  onNextEpisode,
  onVolumeChange,
  onToggleMute,
  onToggleMenu,
  onOpenSleepSettings,
  onTogglePiPOrMini,
  onToggleFullscreen,
  onOpenFile,
  onPanic,
  onScrubStateChange,
  onHoverChange,
  onFocusWithinChange,
}) => {
  const [showRemainingTime, setShowRemainingTime] = useState(false);
  const [scrubPreviewTime, setScrubPreviewTime] = useState<number | null>(null);
  const prefersReducedMotion = Boolean(useReducedMotion());
  const effectiveCurrentTime = scrubPreviewTime ?? currentTime;
  const isPlaying = status === 'playing';
  const isDisabled = status === 'idle' || status === 'opening' || status === 'error';
  const activeChapter = findActiveChapter(chapters, effectiveCurrentTime);
  const abLoopPhase = abLoop ? getAbLoopPhase(abLoop) : 'off';
  const effectiveVisible = visible && !suppressed;
  const barMotion = getTransportBarMotionSpec(effectiveVisible, prefersReducedMotion);

  const btnBase =
    'min-h-[44px] min-w-[44px] md:min-h-[38px] md:min-w-[38px] px-2 sm:px-2.5 items-center justify-center gap-1.5 rounded-lg text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0';
  const btnIdle =
    'text-[#E2E8F0] hover:text-[#BAE6FD] hover:bg-[#38BDF8]/12 active:bg-[#38BDF8]/18';
  const btnActive =
    'text-[#38BDF8] bg-[#38BDF8]/16 hover:bg-[#38BDF8]/24 ring-1 ring-inset ring-[#38BDF8]/30';

  const volumeClusterRef = useRef<HTMLDivElement | null>(null);
  const volumeWheelStateRef = useRef({ volume, muted, onVolumeChange });
  volumeWheelStateRef.current = { volume, muted, onVolumeChange };

  useEffect(() => {
    const el = volumeClusterRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      e.stopPropagation();
      const { volume: curVol, muted: curMuted, onVolumeChange: applyVol } =
        volumeWheelStateRef.current;
      const step = e.deltaY < 0 ? 0.05 : -0.05;
      const base = curMuted ? 0 : curVol;
      const next = Math.max(0, Math.min(1, Math.round((base + step) * 100) / 100));
      applyVol(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div
      data-testid="transport-bar"
      data-visible={effectiveVisible ? 'true' : 'false'}
      data-suppressed={suppressed ? 'true' : 'false'}
      data-no-gesture="true"
      className="relative pointer-events-none w-full"
    >
      {/* Anchored Chapters Dropdown Popover */}
      <ChaptersDropdown
        open={activeMenu === 'chapters'}
        chapters={chapters}
        currentTime={currentTime}
        duration={duration}
        autoSkipSuggestion={autoSkipSuggestion}
        sampler={thumbnailSampler}
        onJumpToChapter={onJumpToChapter}
        onSkipCueJump={onSkipCueJump}
        onClose={() => onToggleMenu(null)}
      />

      {/* Soft non-blurred atmospheric edge scrim underneath the frosted transport deck */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#030712]/72 via-[#030712]/28 to-transparent transition-opacity duration-300 ease-out ${
          effectiveVisible ? 'opacity-100' : 'opacity-0'
        } ${suppressed ? 'invisible' : ''}`}
      />

      {/* Anchored Go-to-Timestamp popover directly above the time readout */}
      <GoToTimePopover
        open={activeMenu === 'gototime' && !suppressed}
        currentTime={currentTime}
        duration={duration}
        shortcutLabel={goToTimeShortcutLabel}
        onJump={(targetSec) => onSeek(targetSec)}
        onClose={() => {
          if (activeMenu === 'gototime') onToggleMenu(null);
        }}
      />

      {/* Floating frosted cinema glass transport deck with smooth slide-up entrance & exit */}
      <div
        aria-hidden={suppressed || undefined}
        inert={suppressed}
        className={`relative px-2 sm:px-4 pb-2 sm:pb-3 pb-safe pl-safe pr-safe ${
          suppressed ? 'invisible' : ''
        }`}
      >
        <motion.div
          data-testid="transport-bar-surface"
          data-visible={effectiveVisible ? 'true' : 'false'}
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 14, scale: 0.992 }
          }
          animate={barMotion.animate}
          transition={barMotion.transition}
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') {
              onHoverChange?.(true);
            }
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') {
              onHoverChange?.(false);
            }
          }}
          onFocusCapture={(e) => {
            const target = e.target as HTMLElement | null;
            const isKeyboardFocus = Boolean(
              target &&
                typeof target.matches === 'function' &&
                target.matches(':focus-visible')
            );
            if (isKeyboardFocus) {
              onFocusWithinChange?.(true);
            }
          }}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              onFocusWithinChange?.(false);
            }
          }}
          className={`relative rounded-2xl bg-[#070E1D]/76 border border-[rgba(186,230,253,0.14)] px-3 sm:px-4 pt-1.5 pb-2 will-change-transform ${
            suppressed
              ? 'shadow-none'
              : 'backdrop-blur-xl shadow-[0_16px_44px_rgba(3,7,18,0.72),inset_0_1px_0_rgba(186,230,253,0.10)]'
          } ${effectiveVisible ? 'pointer-events-auto' : 'pointer-events-none'}`}
        >
          {/* Seek bar row */}
          <SeekBar
            currentTime={currentTime}
            duration={duration}
            bufferedRanges={bufferedRanges}
            bookmarks={bookmarks}
            recentlySavedBookmarkId={recentlySavedBookmarkId}
            bookmarkSavePulseKey={bookmarkSavePulseKey}
            chapters={chapters}
            abLoop={abLoop}
            thumbnailSampler={thumbnailSampler}
            videoWidth={videoWidth}
            videoHeight={videoHeight}
            disabled={isDisabled}
            onSeek={onSeek}
            onScrubStateChange={onScrubStateChange}
            onScrubTimeChange={setScrubPreviewTime}
          />

          {/* Primary transport controls */}
          <div className="mt-0.5 flex items-center justify-between gap-2">
            {/* Left group: Play, Prev/Next (if folder queue), Skip, Volume, Time */}
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
              {hasEpisodeQueue && (
                <button
                  type="button"
                  onClick={onPrevEpisode}
                  disabled={!hasPrevEpisode}
                  aria-label="Previous episode"
                  className={`${btnBase} ${btnIdle} hidden sm:inline-flex disabled:opacity-35`}
                >
                  <SkipBack className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={isDisabled}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                aria-pressed={isPlaying}
                className={`${btnBase} inline-flex bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] disabled:opacity-40`}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
              </button>

              {hasEpisodeQueue && (
                <button
                  type="button"
                  onClick={onNextEpisode}
                  disabled={!hasNextEpisode}
                  aria-label="Next episode"
                  className={`${btnBase} ${btnIdle} hidden sm:inline-flex disabled:opacity-35`}
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onSkip(-10)}
                disabled={isDisabled}
                aria-label="Seek back 10 seconds"
                className={`${btnBase} ${btnIdle} hidden sm:inline-flex disabled:opacity-40`}
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onSkip(10)}
                disabled={isDisabled}
                aria-label="Seek forward 10 seconds"
                className={`${btnBase} ${btnIdle} hidden sm:inline-flex disabled:opacity-40`}
              >
                <RotateCw className="w-4 h-4" />
              </button>

              {/* Volume (supports scroll-wheel fine adjustment on desktop) */}
              <div
                ref={volumeClusterRef}
                title="Scroll to adjust volume"
                className="hidden md:flex items-center gap-1.5 ml-1"
              >
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                  aria-pressed={muted}
                  className={`${btnBase} inline-flex ${btnIdle}`}
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="hp-slider w-20"
                />
              </div>

            {/* Time readout (click to toggle remaining vs total duration) + speed / loop / chapter indicators */}
            <div
              data-testid="time-display"
              className="ml-1.5 sm:ml-2 text-xs sm:text-[13px] font-mono tabular-nums text-[#F8FAFC] whitespace-nowrap select-none flex items-center min-w-0"
            >
              <button
                type="button"
                data-testid="time-mode-toggle"
                onClick={() => setShowRemainingTime((v) => !v)}
                onDoubleClick={() => {
                  if (!isDisabled) {
                    onToggleMenu(activeMenu === 'gototime' ? null : 'gototime');
                  }
                }}
                aria-label={
                  showRemainingTime
                    ? 'Showing remaining time. Click to show total duration, or double-click to jump to a timestamp.'
                    : 'Showing total duration. Click to show remaining time, or double-click to jump to a timestamp.'
                }
                title={
                  showRemainingTime
                    ? `Click for total duration · Double-click or press ${goToTimeShortcutLabel} to jump`
                    : `Click for remaining time · Double-click or press ${goToTimeShortcutLabel} to jump`
                }
                className="min-h-[36px] md:min-h-[34px] inline-flex items-center rounded px-1.5 py-0.5 -mx-1.5 hover:bg-[#38BDF8]/12 transition-colors focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
              >
                <span className={scrubPreviewTime !== null ? 'text-[#BAE6FD]' : undefined}>
                  {formatTime(effectiveCurrentTime)}
                </span>
                <span className="mx-1 text-[#64748B]" aria-hidden="true">
                  /
                </span>
                <span data-testid="time-duration-readout" className="text-[#94A3B8]">
                  {showRemainingTime
                    ? formatRemainingTime(effectiveCurrentTime, duration)
                    : formatTime(duration)}
                </span>
              </button>
              {temporaryPlaybackRate !== null ? (
                <span className="ml-2 text-[#38BDF8] font-semibold">
                  {temporaryPlaybackRate}× boost
                </span>
              ) : (
                playbackRate !== 1 && (
                  <button
                    type="button"
                    onClick={() => onToggleMenu(activeMenu === 'video' ? null : 'video')}
                    title="Adjust playback speed"
                    className="ml-2 text-[#BAE6FD] hover:text-[#38BDF8] transition-colors"
                  >
                    {playbackRate}×
                  </button>
                )
              )}
              {(abLoopPhase !== 'off' || repeatVideo) && (
                <button
                  type="button"
                  data-testid="transport-loop-indicator"
                  onClick={() => onToggleMenu(activeMenu === 'video' ? null : 'video')}
                  title={
                    abLoopPhase === 'active' &&
                    abLoop &&
                    abLoop.startSec !== null &&
                    abLoop.endSec !== null
                      ? `A–B Loop active (${formatTime(abLoop.startSec)} → ${formatTime(abLoop.endSec)})`
                      : abLoopPhase === 'pending-b'
                      ? 'Loop point A set — press R to set point B'
                      : 'Repeat video enabled'
                  }
                  className="hidden sm:inline-flex items-center gap-1 ml-2 pl-2 border-l border-[rgba(186,230,253,0.18)] font-sans text-xs font-medium text-[#38BDF8] hover:text-[#BAE6FD] transition-colors"
                >
                  <Repeat className="w-3 h-3 shrink-0" />
                  <span>
                    {abLoopPhase === 'active'
                      ? 'A–B'
                      : abLoopPhase === 'pending-b'
                      ? 'A…'
                      : 'Repeat'}
                  </span>
                </button>
              )}
              {(volumeBoostPct > 100 || loudnessMode !== 'off') && (
                <button
                  type="button"
                  data-testid="transport-audio-dynamics-indicator"
                  onClick={() => onToggleMenu(activeMenu === 'audio' ? null : 'audio')}
                  title="Volume boost or dynamic range leveling active — click to adjust"
                  className="hidden sm:inline-flex items-center gap-1 ml-2 pl-2 border-l border-[rgba(186,230,253,0.18)] font-sans text-xs font-medium text-[#BAE6FD] hover:text-[#38BDF8] transition-colors"
                >
                  <Volume2 className="w-3 h-3 shrink-0 text-[#38BDF8]" />
                  <span className="font-mono tabular-nums">
                    {[
                      volumeBoostPct > 100 ? `${volumeBoostPct}%` : null,
                      loudnessMode !== 'off' ? LOUDNESS_MODE_PRESETS[loudnessMode].shortLabel : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              )}
              {sleepTimerLabel && (
                <button
                  type="button"
                  data-testid="transport-sleep-indicator"
                  onClick={() => {
                    if (onOpenSleepSettings) {
                      onOpenSleepSettings();
                    } else {
                      onToggleMenu(activeMenu === 'video' ? null : 'video');
                    }
                  }}
                  title={`Sleep timer active (${sleepTimerLabel}) — click to adjust`}
                  className="hidden sm:inline-flex items-center gap-1 ml-2 pl-2 border-l border-[rgba(186,230,253,0.18)] font-sans text-xs font-medium text-[#BAE6FD] hover:text-[#38BDF8] transition-colors"
                >
                  <Moon className="w-3 h-3 shrink-0 text-[#38BDF8]" />
                  <span className="font-mono tabular-nums">{sleepTimerLabel}</span>
                </button>
              )}
              {activeChapter && (
                <button
                  type="button"
                  onClick={() => onToggleMenu(activeMenu === 'chapters' ? null : 'chapters')}
                  title={`Current chapter: ${activeChapter.title}`}
                  data-testid="active-chapter-pill"
                  className="hidden lg:inline-flex items-center gap-1 ml-2.5 pl-2.5 border-l border-[rgba(186,230,253,0.18)] font-sans text-xs text-[#BAE6FD] hover:text-[#38BDF8] max-w-[160px] truncate transition-colors"
                >
                  <span className="truncate">{activeChapter.title}</span>
                </button>
              )}
            </div>
          </div>

          {/* Right group: responsive primary actions + mobile More overflow sheet */}
          <div className="flex items-center gap-1 shrink-0">
            {showTouchPanic && (
              <button
                type="button"
                onClick={onPanic}
                aria-label="Panic redirect"
                className={`${btnBase} inline-flex text-rose-200 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/25`}
              >
                <AlertTriangle className="w-4 h-4" />
                <span className="hidden lg:inline text-xs">Panic</span>
              </button>
            )}

            {hasEpisodeQueue && (
              <button
                type="button"
                data-testid="episodes-menu-btn"
                onClick={() => onToggleMenu(activeMenu === 'episodes' ? null : 'episodes')}
                aria-label={
                  isTemporaryPlaylist
                    ? `Temporary playlist (${episodeCount} videos)`
                    : `Episode queue (${episodeCount} videos)`
                }
                aria-expanded={activeMenu === 'episodes'}
                className={`${btnBase} hidden md:inline-flex ${activeMenu === 'episodes' ? btnActive : btnIdle}`}
              >
                <ListVideo className="w-4 h-4" />
                <span className="hidden xl:inline text-xs">
                  {isTemporaryPlaylist ? 'Playlist' : 'Episodes'}
                </span>
                {episodeCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-[#BAE6FD]">
                    {episodeCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              data-testid="chapters-menu-btn"
              onClick={() => onToggleMenu(activeMenu === 'chapters' ? null : 'chapters')}
              disabled={isDisabled}
              aria-label={
                chapters.length > 0
                  ? `Chapters (${chapters.length})`
                  : 'Chapters'
              }
              aria-haspopup="menu"
              aria-expanded={activeMenu === 'chapters'}
              title={
                activeChapter
                  ? `Chapters · ${activeChapter.title}`
                  : 'Chapters'
              }
              className={`${btnBase} hidden sm:inline-flex ${
                activeMenu === 'chapters' || chapters.length > 0 ? btnActive : btnIdle
              } disabled:opacity-40`}
            >
              <ListOrdered className="w-4 h-4" />
              <span className="hidden xl:inline text-xs">Chapters</span>
              {chapters.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums">{chapters.length}</span>
              )}
            </button>

            <button
              type="button"
              data-testid="bookmarks-menu-btn"
              onClick={() => onToggleMenu(activeMenu === 'bookmarks' ? null : 'bookmarks')}
              disabled={isDisabled}
              aria-label={`Timestamp bookmarks (${bookmarks.length} saved)`}
              aria-expanded={activeMenu === 'bookmarks'}
              className={`${btnBase} hidden sm:inline-flex ${
                activeMenu === 'bookmarks' || bookmarks.length > 0 ? btnActive : btnIdle
              } disabled:opacity-40`}
            >
              <motion.span
                key={`bm-toolbar-icon-${bookmarkSavePulseKey}`}
                initial={
                  bookmarkSavePulseKey > 0 && !prefersReducedMotion
                    ? { scale: 0.74 }
                    : false
                }
                animate={{ scale: 1 }}
                transition={BOOKMARK_MARKER_SPRING}
                className="inline-flex items-center will-change-transform"
              >
                <Bookmark className="w-4 h-4" />
              </motion.span>
              {bookmarks.length > 0 && (
                <motion.span
                  key={`bm-toolbar-count-${bookmarkSavePulseKey}-${bookmarks.length}`}
                  data-testid="bookmarks-menu-count"
                  initial={
                    bookmarkSavePulseKey > 0 && !prefersReducedMotion
                      ? { scale: 0.76, opacity: 0.7 }
                      : false
                  }
                  animate={{ scale: 1, opacity: 1 }}
                  transition={BOOKMARK_MARKER_SPRING}
                  className="text-[11px] font-mono tabular-nums will-change-transform"
                >
                  {bookmarks.length}
                </motion.span>
              )}
            </button>

            <button
              type="button"
              onClick={() => onToggleMenu(activeMenu === 'audio' ? null : 'audio')}
              aria-label="Audio tracks, volume boost, and equalizer"
              aria-expanded={activeMenu === 'audio'}
              className={`${btnBase} hidden sm:inline-flex ${
                activeMenu === 'audio' || volumeBoostPct > 100 || loudnessMode !== 'off'
                  ? btnActive
                  : btnIdle
              }`}
            >
              <Headphones className="w-4 h-4" />
              <span className="hidden xl:inline text-xs">Audio</span>
            </button>

            <button
              type="button"
              data-testid="subtitles-menu-btn"
              onClick={() => onToggleMenu(activeMenu === 'subtitles' ? null : 'subtitles')}
              aria-label="Subtitles, timing, and transcript"
              aria-expanded={activeMenu === 'subtitles'}
              className={`${btnBase} inline-flex ${
                activeMenu === 'subtitles' || subtitlesEnabled ? btnActive : btnIdle
              }`}
            >
              <Captions className="w-4 h-4" />
              <span className="hidden xl:inline text-xs">Subtitles</span>
            </button>

            <button
              type="button"
              data-testid="video-menu-btn"
              onClick={() => onToggleMenu(activeMenu === 'video' ? null : 'video')}
              aria-label="Color, shaders, speed, and video framing"
              aria-expanded={activeMenu === 'video'}
              className={`${btnBase} ${showTouchPanic ? 'hidden sm:inline-flex' : 'inline-flex'} ${
                activeMenu === 'video' ? btnActive : btnIdle
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden xl:inline text-xs">Video</span>
            </button>

            {animeTrackerVisible && (
              <button
                type="button"
                onClick={() => onToggleMenu(activeMenu === 'anime' ? null : 'anime')}
                aria-label="Anime tracking"
                aria-expanded={activeMenu === 'anime'}
                className={`${btnBase} hidden md:inline-flex ${activeMenu === 'anime' ? btnActive : btnIdle}`}
              >
                <Sparkles className="w-4 h-4" />
                <span className="hidden lg:inline text-xs max-w-[120px] truncate">
                  {animeMatchSummary || 'Track'}
                </span>
              </button>
            )}

            <button
              type="button"
              data-testid="pip-mini-btn"
              onClick={onTogglePiPOrMini}
              disabled={isDisabled}
              aria-label="Picture-in-Picture or Mini-Player"
              aria-pressed={isNativePiP}
              title="Mini-Player / Picture-in-Picture"
              className={`${btnBase} hidden md:inline-flex ${isNativePiP ? btnActive : btnIdle} disabled:opacity-40`}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenFile}
              aria-label="Open another file"
              className={`${btnBase} hidden md:inline-flex ${btnIdle}`}
            >
              <FolderOpen className="w-4 h-4" />
            </button>

            <button
              type="button"
              data-testid="shortcuts-menu-btn"
              onClick={() => onToggleMenu(activeMenu === 'shortcuts' ? null : 'shortcuts')}
              aria-label="Keyboard shortcuts"
              aria-expanded={activeMenu === 'shortcuts'}
              title="Keyboard shortcuts (?)"
              className={`${btnBase} hidden md:inline-flex ${activeMenu === 'shortcuts' ? btnActive : btnIdle}`}
            >
              <Keyboard className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => onToggleMenu(activeMenu === 'settings' ? null : 'settings')}
              aria-label="Player settings, gestures, shortcuts, and diagnostics"
              aria-expanded={activeMenu === 'settings'}
              className={`${btnBase} hidden md:inline-flex ${activeMenu === 'settings' ? btnActive : btnIdle}`}
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Compact overflow trigger on narrow/mobile viewports (< md) so every control fits without clipping */}
            <button
              type="button"
              data-testid="more-tools-btn"
              onClick={() => onToggleMenu(activeMenu === 'more' ? null : 'more')}
              aria-label="More playback tools and settings"
              aria-expanded={activeMenu === 'more'}
              className={`${btnBase} inline-flex md:hidden ${activeMenu === 'more' ? btnActive : btnIdle}`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen || isFullWindow ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-pressed={isFullscreen || isFullWindow}
              className={`${btnBase} inline-flex ${isFullscreen || isFullWindow ? btnActive : btnIdle}`}
            >
              {isFullscreen || isFullWindow ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
        </motion.div>
      </div>
    </div>
  );
};

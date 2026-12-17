import { RefreshPictureButton } from '../RefreshPictureButton';
import React from 'react';
import {
  AlertTriangle,
  Bookmark,
  Clock,
  FolderOpen,
  Headphones,
  Keyboard,
  ListOrdered,
  ListVideo,
  Moon,
  PictureInPicture2,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import type { ActiveMenuId } from '../../types/player';

interface MoreToolsMenuProps {
  isDisabled: boolean;
  chaptersCount: number;
  bookmarksCount: number;
  hasEpisodeQueue: boolean;
  episodeCount: number;
  isTemporaryPlaylist: boolean;
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  animeTrackerVisible: boolean;
  animeMatchSummary?: string | null;
  showTouchPanic: boolean;
  isNativePiP: boolean;
  sleepTimerLabel?: string | null;
  onOpenMenu: (menu: ActiveMenuId) => void;
  onOpenSleepSettings?: () => void;
  onSkip: (deltaSec: number) => void;
  onPrevEpisode: () => void;
  onNextEpisode: () => void;
  onTogglePiPOrMini: () => void;
  onReloadPicture?: () => void;
  onRefreshPicture: () => void;
  onOpenFile: () => void;
  onPanic: () => void;
  onClose: () => void;
}

export const MoreToolsMenu: React.FC<MoreToolsMenuProps> = ({
  isDisabled,
  chaptersCount,
  bookmarksCount,
  hasEpisodeQueue,
  episodeCount,
  isTemporaryPlaylist,
  hasPrevEpisode,
  hasNextEpisode,
  animeTrackerVisible,
  animeMatchSummary,
  showTouchPanic,
  isNativePiP,
  sleepTimerLabel,
  onOpenMenu,
  onOpenSleepSettings,
  onSkip,
  onPrevEpisode,
  onNextEpisode,
  onTogglePiPOrMini,
  onRefreshPicture,
  onReloadPicture,
  onOpenFile,
  onPanic,
  onClose,
}) => {
  const rowBtn =
    'w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#030712]/50 hover:bg-[#1E293B] border border-[rgba(186,230,253,0.08)] flex items-center justify-between gap-3 text-left text-sm text-[#F8FAFC] transition-colors disabled:opacity-40';

  return (
    <div className="space-y-3" data-testid="more-tools-menu">
      {/* Quick Seek / Episode Jump row */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onSkip(-10)}
          className="min-h-[44px] px-3 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <RotateCcw className="w-4 h-4 text-[#BAE6FD]" />
          Back 10s
        </button>
        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onSkip(10)}
          className="min-h-[44px] px-3 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <RotateCw className="w-4 h-4 text-[#BAE6FD]" />
          Forward 10s
        </button>
      </div>

      <RefreshPictureButton disabled={isDisabled} onRefresh={onRefreshPicture} onReload={onReloadPicture} />

      {hasEpisodeQueue && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!hasPrevEpisode}
            onClick={() => {
              onPrevEpisode();
              onClose();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 disabled:opacity-35"
          >
            <SkipBack className="w-4 h-4" />
            Previous
          </button>
          <button
            type="button"
            disabled={!hasNextEpisode}
            onClick={() => {
              onNextEpisode();
              onClose();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 disabled:opacity-35"
          >
            Next
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary panels & utilities */}
      <div className="space-y-1.5">
        <button type="button" onClick={() => onOpenMenu('audio')} className={rowBtn}>
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Headphones className="w-4 h-4 text-[#38BDF8]" />
            Audio tracks & equalizer
          </span>
        </button>

        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onOpenMenu('chapters')}
          className={rowBtn}
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <ListOrdered className="w-4 h-4 text-[#38BDF8]" />
            Chapters
          </span>
          {chaptersCount > 0 && (
            <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">{chaptersCount}</span>
          )}
        </button>

        <button
          type="button"
          disabled={isDisabled}
          onClick={() => onOpenMenu('bookmarks')}
          className={rowBtn}
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Bookmark className="w-4 h-4 text-[#38BDF8]" />
            Timestamp bookmarks
          </span>
          {bookmarksCount > 0 && (
            <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">{bookmarksCount}</span>
          )}
        </button>

        <button
          type="button"
          data-testid="more-tools-goto-time-btn"
          disabled={isDisabled}
          onClick={() => onOpenMenu('gototime')}
          className={rowBtn}
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Clock className="w-4 h-4 text-[#38BDF8]" />
            Jump to timestamp
          </span>
        </button>

        {hasEpisodeQueue && (
          <button type="button" onClick={() => onOpenMenu('episodes')} className={rowBtn}>
            <span className="inline-flex items-center gap-2.5 font-medium">
              <ListVideo className="w-4 h-4 text-[#38BDF8]" />
              {isTemporaryPlaylist ? 'Temporary playlist' : 'Episode queue'}
            </span>
            <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">{episodeCount}</span>
          </button>
        )}

        {sleepTimerLabel && (
          <button
            type="button"
            onClick={() => (onOpenSleepSettings ? onOpenSleepSettings() : onOpenMenu('video'))}
            className={rowBtn}
          >
            <span className="inline-flex items-center gap-2.5 font-medium">
              <Moon className="w-4 h-4 text-[#38BDF8]" />
              Sleep timer
            </span>
            <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">{sleepTimerLabel}</span>
          </button>
        )}

        {animeTrackerVisible && (
          <button type="button" onClick={() => onOpenMenu('anime')} className={rowBtn}>
            <span className="inline-flex items-center gap-2.5 font-medium min-w-0">
              <Sparkles className="w-4 h-4 text-[#38BDF8] shrink-0" />
              <span className="truncate">{animeMatchSummary || 'Anime tracking'}</span>
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={isDisabled}
          onClick={() => {
            onTogglePiPOrMini();
            onClose();
          }}
          className={rowBtn}
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <PictureInPicture2 className="w-4 h-4 text-[#38BDF8]" />
            {isNativePiP ? 'Exit Picture-in-Picture' : 'Mini-Player / Picture-in-Picture'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenFile();
          }}
          className={rowBtn}
        >
          <span className="inline-flex items-center gap-2.5 font-medium">
            <FolderOpen className="w-4 h-4 text-[#38BDF8]" />
            Open another file
          </span>
        </button>

        <button type="button" onClick={() => onOpenMenu('shortcuts')} className={rowBtn}>
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Keyboard className="w-4 h-4 text-[#38BDF8]" />
            Keyboard shortcuts
          </span>
        </button>

        <button type="button" onClick={() => onOpenMenu('settings')} className={rowBtn}>
          <span className="inline-flex items-center gap-2.5 font-medium">
            <Settings className="w-4 h-4 text-[#38BDF8]" />
            Player settings
          </span>
        </button>

        {showTouchPanic && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onPanic();
            }}
            className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/25 flex items-center gap-2.5 text-sm font-medium text-rose-200 transition-colors"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Panic redirect
          </button>
        )}
      </div>
    </div>
  );
};

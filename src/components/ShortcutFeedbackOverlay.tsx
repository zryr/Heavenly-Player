import React from 'react';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Camera,
  Captions,
  ChevronLeft,
  ChevronRight,
  FileText,
  Gauge,
  Headphones,
  Keyboard,
  Lock,
  Maximize,
  Maximize2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { getBookmarkSaveBadgeMotionSpec } from '../lib/layoutTransitionLogic';
import type { ShortcutFeedbackPayload } from '../lib/shortcutOverlayLogic';
import type { ShortcutActionId } from '../types/player';

interface ShortcutFeedbackOverlayProps {
  toast: ShortcutFeedbackPayload | null;
  enabled: boolean;
  controlsVisible: boolean;
  miniPlayer: boolean;
}

function renderShortcutIcon(actionId: ShortcutActionId, detail?: string) {
  const cls = 'w-4 h-4 text-[#38BDF8] shrink-0';
  switch (actionId) {
    case 'playPause':
    case 'playPauseAlt':
      return detail?.toLowerCase().includes('pause') ? (
        <Pause className={`${cls} fill-current`} />
      ) : (
        <Play className={`${cls} fill-current`} />
      );
    case 'seekBackShort':
    case 'seekBackLong':
      return <RotateCcw className={cls} />;
    case 'seekForwardShort':
    case 'seekForwardLong':
      return <RotateCw className={cls} />;
    case 'volumeUp':
    case 'volumeDown':
      return <Volume2 className={cls} />;
    case 'mute':
      return detail?.toLowerCase().includes('muted') && !detail.toLowerCase().includes('unmuted') ? (
        <VolumeX className={cls} />
      ) : (
        <Volume2 className={cls} />
      );
    case 'speedDown':
    case 'speedUp':
      return <Gauge className={cls} />;
    case 'fullscreen':
      return <Maximize className={cls} />;
    case 'toggleSubtitles':
      return <Captions className={cls} />;
    case 'openAudioMenu':
      return <Headphones className={cls} />;
    case 'toggleZoom':
      return <Maximize2 className={cls} />;
    case 'toggleFps':
      return <Activity className={cls} />;
    case 'toggleTranscript':
      return <FileText className={cls} />;
    case 'addBookmark':
      return <Bookmark className={`${cls} fill-current`} />;
    case 'prevBookmark':
    case 'nextBookmark':
      return <Bookmark className={cls} />;
    case 'frameStepBack':
      return <StepBack className={cls} />;
    case 'frameStepForward':
      return <StepForward className={cls} />;
    case 'prevChapter':
      return <ChevronLeft className={cls} />;
    case 'nextChapter':
      return <ChevronRight className={cls} />;
    case 'prevEpisode':
      return <SkipBack className={cls} />;
    case 'nextEpisode':
      return <SkipForward className={cls} />;
    case 'captureFrame':
      return <Camera className={cls} />;
    case 'abLoop':
      return <Repeat className={cls} />;
    case 'toggleLock':
      return <Lock className={cls} />;
    case 'panic':
      return <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />;
    default:
      return <Keyboard className={cls} />;
  }
}

/**
 * Tactile on-screen visual feedback overlay that briefly displays the active keyboard shortcut's
 * name, physical keycap combination (including live remapped keys), optional live state value,
 * and rapid-repeat counter without ever intercepting pointer input or overlapping other HUDs.
 */
export const ShortcutFeedbackOverlay: React.FC<ShortcutFeedbackOverlayProps> = ({
  toast,
  enabled,
  controlsVisible,
  miniPlayer,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  if (!enabled || miniPlayer) return null;

  const isPanic = toast?.actionId === 'panic';
  const isBookmarkSave = toast?.actionId === 'addBookmark';
  const bookmarkBadgeMotion = getBookmarkSaveBadgeMotionSpec(prefersReducedMotion);

  return (
    <MotionConfig reducedMotion="user">
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-[35] px-4 max-w-[92vw] transition-[top] duration-200 ${
          controlsVisible ? 'top-16 sm:top-[68px]' : 'top-5'
        }`}
      >
        <AnimatePresence mode="wait">
          {toast && (
            <motion.div
              key={isBookmarkSave ? `${toast.actionId}-${toast.sequence}` : toast.actionId}
              initial={
                isBookmarkSave
                  ? { opacity: 0, y: -5, scale: bookmarkBadgeMotion.initial.scale }
                  : { opacity: 0, y: -6, scale: 0.97 }
              }
              animate={
                isBookmarkSave
                  ? { opacity: 1, y: 0, scale: bookmarkBadgeMotion.animate.scale }
                  : { opacity: 1, y: 0, scale: 1 }
              }
              exit={
                isBookmarkSave
                  ? {
                      opacity: 0,
                      y: -3,
                      scale: bookmarkBadgeMotion.exit.scale,
                      transition: { duration: 0.1 },
                    }
                  : { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.08 } }
              }
              transition={
                isBookmarkSave
                  ? bookmarkBadgeMotion.transition
                  : { duration: 0.14, ease: [0.16, 1, 0.3, 1] }
              }
              data-testid="shortcut-feedback-overlay"
              data-shortcut-action={toast.actionId}
              data-shortcut-binding={toast.binding}
              data-repeat-count={toast.repeatCount}
              data-bookmark-success={isBookmarkSave ? 'true' : 'false'}
              className={`relative overflow-hidden rounded-xl bg-[#0F172A]/96 backdrop-blur-md border shadow-[0_16px_42px_rgba(3,7,18,0.8)] will-change-transform ${
                isPanic
                  ? 'border-rose-400/55'
                  : isBookmarkSave
                    ? 'border-sky-300/65 shadow-[0_16px_42px_rgba(3,7,18,0.8),0_0_24px_rgba(56,189,248,0.22)]'
                    : 'border-[#38BDF8]/50'
              }`}
            >
              <div className="flex items-center gap-3 px-3.5 py-2.5">
                {/* Action Icon */}
                <motion.div
                  key={isBookmarkSave ? `bm-icon-${toast.sequence}` : 'icon-steady'}
                  initial={
                    isBookmarkSave
                      ? { scale: bookmarkBadgeMotion.iconInitialScale }
                      : false
                  }
                  animate={{ scale: bookmarkBadgeMotion.iconAnimateScale }}
                  transition={bookmarkBadgeMotion.transition.scale}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 will-change-transform ${
                    isPanic
                      ? 'bg-rose-500/18 border-rose-400/40'
                      : 'bg-[#38BDF8]/15 border-[#38BDF8]/32'
                  }`}
                >
                  {renderShortcutIcon(toast.actionId, toast.detail)}
                </motion.div>

                {/* Action Name + Live Detail */}
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      data-testid="shortcut-overlay-label"
                      className="text-xs sm:text-[13px] font-semibold text-[#F8FAFC] whitespace-nowrap truncate max-w-[220px] sm:max-w-[280px]"
                    >
                      {toast.label}
                    </span>
                    {toast.repeatCount > 1 && (
                      <span
                        data-testid="shortcut-overlay-repeat"
                        className="px-1.5 py-0.5 rounded bg-[#38BDF8]/22 border border-[#38BDF8]/40 font-mono text-[10px] font-semibold tabular-nums text-[#BAE6FD]"
                      >
                        ×{toast.repeatCount}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-[#CBD5E1]">
                    <span className="uppercase tracking-wider text-[10px] text-[#94A3B8]">
                      {toast.category}
                    </span>
                    {toast.detail && (
                      <>
                        <span aria-hidden="true" className="text-[#64748B]">
                          ·
                        </span>
                        <span
                          data-testid="shortcut-overlay-detail"
                          className="font-mono tabular-nums text-[#BAE6FD] font-medium"
                        >
                          {toast.detail}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Physical Keycap Combination */}
                {toast.keycaps.length > 0 && (
                  <div
                    data-testid="shortcut-overlay-keycaps"
                    className="flex items-center gap-1 pl-2 ml-0.5 border-l border-[rgba(186,230,253,0.12)] shrink-0"
                  >
                    {toast.keycaps.map((cap, idx) => (
                      <React.Fragment key={`${cap}-${idx}`}>
                        {idx > 0 && (
                          <span className="text-[10px] font-mono text-[#64748B]">+</span>
                        )}
                        <kbd className="min-w-[26px] h-[26px] px-2 rounded-md bg-[#030712]/90 border border-[#38BDF8]/35 shadow-[inset_0_-1px_0_rgba(56,189,248,0.28)] font-mono text-[11px] font-semibold text-[#BAE6FD] inline-flex items-center justify-center">
                          {cap}
                        </kbd>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>

              {/* Smooth lifetime countdown hairline (resets cleanly on every sequence trigger) */}
              <motion.div
                key={toast.sequence}
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: toast.durationMs / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`h-[2px] w-full ${
                  isPanic
                    ? 'bg-gradient-to-r from-rose-400 to-rose-300'
                    : 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA]'
                }`}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

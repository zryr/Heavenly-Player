import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { formatTime } from '../lib/format';
import type { ConfirmedAnimeMatch, ResumeRecord } from '../types/player';
import { OverlayShell } from './OverlayShell';

interface ResumeModalProps {
  record: ResumeRecord | null;
  onContinue: () => void;
  onStartOver: () => void;
}

export const ResumeModal: React.FC<ResumeModalProps> = ({
  record,
  onContinue,
  onStartOver,
}) => {
  return (
    <OverlayShell
      open={record !== null}
      title="Resume playback?"
      subtitle={record?.fileName}
      onClose={onContinue}
      align="center"
      widthClass="md:w-[400px]"
      modal
      ariaLabel="Resume playback prompt"
    >
      {record && (
        <div className="space-y-4">
          <p className="text-sm text-[#CBD5E1] leading-relaxed">
            You previously stopped at{' '}
            <strong className="font-mono tabular-nums text-[#BAE6FD]">
              {formatTime(record.positionSec)}
            </strong>
            {record.durationSec > 0 ? (
              <>
                {' '}
                of{' '}
                <span className="font-mono tabular-nums text-[#94A3B8]">
                  {formatTime(record.durationSec)}
                </span>
              </>
            ) : null}
            .
          </p>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={onContinue}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              Continue ({formatTime(record.positionSec)})
            </button>
            <button
              type="button"
              onClick={onStartOver}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-[#F8FAFC] font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Start over
            </button>
          </div>
        </div>
      )}
    </OverlayShell>
  );
};

interface WatchConfirmModalProps {
  open: boolean;
  match: ConfirmedAnimeMatch | null;
  skipWarning: { provider: string; skippedEpisodes: number[] } | null;
  onConfirmWatched: (allowSkipIntervening: boolean) => void;
  onDismiss: () => void;
}

export const WatchConfirmModal: React.FC<WatchConfirmModalProps> = ({
  open,
  match,
  skipWarning,
  onConfirmWatched,
  onDismiss,
}) => {
  return (
    <OverlayShell
      open={open && match !== null}
      title="Mark episode watched?"
      subtitle={match?.title}
      onClose={onDismiss}
      align="center"
      widthClass="md:w-[420px]"
      modal
      ariaLabel="Mark episode watched confirmation"
    >
      {match && (
        <div className="space-y-4">
          <p className="text-sm text-[#CBD5E1] leading-relaxed">
            Finished{' '}
            <strong className="text-[#F8FAFC]">{match.title}</strong>
            {match.episode !== null && (
              <>
                {' · '}
                <span className="font-mono tabular-nums text-[#BAE6FD]">
                  Episode {match.episode}
                  {match.episodeEnd ? `–${match.episodeEnd}` : ''}
                </span>
              </>
            )}
            . Update your enabled anime tracker progress?
          </p>

          {skipWarning && (
            <div className="rounded-lg bg-amber-500/12 border border-amber-400/28 p-3 text-xs text-amber-100 space-y-1">
              <div className="font-medium">Intervening episodes detected</div>
              <p>
                Updating {skipWarning.provider.toUpperCase()} to Episode {match.episodeEnd ?? match.episode} will advance past episode(s){' '}
                <span className="font-mono">{skipWarning.skippedEpisodes.join(', ')}</span>. Confirm below if you want to include them.
              </p>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => onConfirmWatched(Boolean(skipWarning))}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {skipWarning ? 'Confirm & advance progress' : 'Mark watched'}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-[#F8FAFC] font-medium text-sm transition-colors"
            >
              Not yet
            </button>
          </div>
        </div>
      )}
    </OverlayShell>
  );
};

interface NonBlockingBannersProps {
  recoveryPrompt: 'audio-suspended' | 'file-revoked' | null;
  animeSuggestionText: string | null;
  onTapToPlay: () => void;
  onReselectFile: () => void;
  onOpenAnimeSuggestion: () => void;
  onDismissAnimeSuggestion: () => void;
}

export const NonBlockingBanners: React.FC<NonBlockingBannersProps> = ({
  recoveryPrompt,
  animeSuggestionText,
  onTapToPlay,
  onReselectFile,
  onOpenAnimeSuggestion,
  onDismissAnimeSuggestion,
}) => {
  return (
    <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 w-[calc(100%-24px)] max-w-md">
      {recoveryPrompt === 'audio-suspended' && (
        <div className="pointer-events-auto w-full rounded-xl bg-[#0F172A]/95 border border-[#38BDF8]/35 px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#BAE6FD]">
            <AlertCircle className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span>Audio was suspended by the browser.</span>
          </div>
          <button
            type="button"
            onClick={onTapToPlay}
            className="min-h-[36px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Tap to Play
          </button>
        </div>
      )}

      {recoveryPrompt === 'file-revoked' && (
        <div className="pointer-events-auto w-full rounded-xl bg-[#0F172A]/95 border border-amber-400/35 px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-amber-100">
            <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Safari released file access after sleep. Your playhead was saved.</span>
          </div>
          <button
            type="button"
            onClick={onReselectFile}
            className="min-h-[36px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Reselect file
          </button>
        </div>
      )}

      {animeSuggestionText && !recoveryPrompt && (
        <div
          data-testid="anime-suggestion-banner"
          className="pointer-events-auto w-full rounded-xl bg-[#0F172A]/92 backdrop-blur-md border border-[rgba(186,230,253,0.16)] px-3.5 py-2 shadow-xl flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={onOpenAnimeSuggestion}
            className="flex-1 min-w-0 flex items-center gap-2 text-left text-xs text-[#E2E8F0] hover:text-[#BAE6FD]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="truncate">{animeSuggestionText}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAnimeSuggestion}
            className="min-h-[32px] px-2.5 rounded-md bg-[#38BDF8]/18 hover:bg-[#38BDF8]/28 text-[#BAE6FD] text-xs font-medium whitespace-nowrap shrink-0"
          >
            Review
          </button>
          <button
            type="button"
            onClick={onDismissAnimeSuggestion}
            aria-label="Dismiss anime suggestion"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-md text-[#94A3B8] hover:text-[#BAE6FD] hover:bg-[#38BDF8]/10 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

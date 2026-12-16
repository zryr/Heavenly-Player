import React, { useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { estimateBufferingProgress } from '../lib/bufferingLogic';
import type { PlaybackStatus } from '../types/player';

interface BufferingOverlayProps {
  status: PlaybackStatus;
  fileName: string;
  readyState: number;
  networkState?: number;
  bufferedRanges: Array<{ start: number; end: number }>;
  currentTime: number;
  duration: number;
  sourceKind?: 'file' | 'url' | 'magnet';
  compact?: boolean;
  onCancelOpening?: () => void;
}

/**
 * Calm Opening / Buffering overlay with a media readyState-driven estimated progress bar.
 * Adapts cleanly between the full video stage and the compact in-page mini-player.
 */
export const BufferingOverlay: React.FC<BufferingOverlayProps> = ({
  status,
  fileName,
  readyState,
  networkState,
  bufferedRanges,
  currentTime,
  duration,
  sourceKind = 'file',
  compact = false,
  onCancelOpening,
}) => {
  const estimate = useMemo(
    () =>
      estimateBufferingProgress({
        status,
        readyState,
        networkState,
        bufferedRanges,
        currentTime,
        duration,
        sourceKind,
      }),
    [status, readyState, networkState, bufferedRanges, currentTime, duration, sourceKind]
  );

  const heading = status === 'opening' ? 'Opening media' : 'Buffering';
  const progressRatio = Math.max(0.04, Math.min(1, estimate.percent / 100));

  if (compact) {
    return (
      <div
        data-testid="buffering-overlay"
        data-ready-state={estimate.readyState}
        data-progress-pct={estimate.percent}
        className="absolute inset-0 z-25 flex items-center justify-center bg-[#030712]/70 backdrop-blur-xs px-4"
      >
        <div className="w-full max-w-[230px] rounded-xl bg-[#0F172A]/95 border border-[rgba(186,230,253,0.16)] px-3.5 py-3 space-y-2 shadow-xl">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#F8FAFC] truncate">
              <Loader2 className="w-3.5 h-3.5 text-[#38BDF8] animate-spin shrink-0" />
              {heading}
            </span>
            <span
              data-testid="buffering-percent"
              className="font-mono tabular-nums text-[#BAE6FD] font-semibold shrink-0"
            >
              {estimate.percent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${heading} progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={estimate.percent}
            className="h-1.5 w-full rounded-full bg-[#1E293B] overflow-hidden"
          >
            <div
              className="h-full w-full origin-left bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] transition-transform duration-200 ease-out"
              style={{ transform: `scaleX(${progressRatio})` }}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="buffering-overlay"
      data-ready-state={estimate.readyState}
      data-progress-pct={estimate.percent}
      className="absolute inset-0 z-25 flex items-center justify-center bg-[#030712]/65 backdrop-blur-xs px-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#0F172A]/95 border border-[rgba(186,230,253,0.16)] px-6 py-5 space-y-3.5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-5 h-5 text-[#38BDF8] animate-spin shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#F8FAFC] leading-tight">
                {heading}
              </div>
              <div
                data-testid="buffering-stage-label"
                className="text-xs text-[#94A3B8] truncate mt-0.5"
              >
                {estimate.stageLabel}
                {estimate.bufferedAheadSec >= 0.5
                  ? ` · +${estimate.bufferedAheadSec.toFixed(1)}s buffered`
                  : ''}
              </div>
            </div>
          </div>
          <span
            data-testid="buffering-percent"
            className="font-mono text-sm font-semibold tabular-nums text-[#BAE6FD] shrink-0"
          >
            {estimate.percent}%
          </span>
        </div>

        {/* Smooth readyState-driven progress bar */}
        <div
          role="progressbar"
          aria-label={`${heading}: ${estimate.stageLabel}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={estimate.percent}
          className="h-2 w-full rounded-full bg-[#1E293B] overflow-hidden"
        >
          <div
            className="h-full w-full origin-left bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>

        <div className="flex items-center justify-between gap-3 pt-0.5">
          <p className="text-xs text-[#94A3B8] truncate min-w-0" title={fileName}>
            {fileName || 'Preparing stream'}
          </p>
          {status === 'opening' && onCancelOpening && (
            <button
              type="button"
              onClick={onCancelOpening}
              className="min-h-[34px] px-3.5 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] transition-colors shrink-0"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

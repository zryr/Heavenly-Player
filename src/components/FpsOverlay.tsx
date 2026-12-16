import React, { useEffect, useState } from 'react';
import type { PlaybackDiagnostics, PlaybackStatus } from '../types/player';

interface FpsOverlayProps {
  visible: boolean;
  status: PlaybackStatus;
  diagnostics: PlaybackDiagnostics;
  interactionStamp: number;
}

/**
 * Toggleable FPS overlay driven by actual presented frames.
 * Keeps Measured Playback FPS strictly separate from Source FPS and Display Hz.
 * Fades to translucent after ~3 seconds of idle playback and restores opacity on interaction or focus.
 */
export const FpsOverlay: React.FC<FpsOverlayProps> = ({
  visible,
  status,
  diagnostics,
  interactionStamp,
}) => {
  const [dimmed, setDimmed] = useState(false);

  useEffect(() => {
    if (!visible) {
      setDimmed(false);
      return;
    }
    setDimmed(false);
    const timer = window.setTimeout(() => {
      setDimmed(true);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [visible, interactionStamp]);

  if (!visible) return null;

  const isMeasuring = status === 'playing';
  const measuredLabel =
    !isMeasuring
      ? 'Paused'
      : diagnostics.measuredFps !== null
        ? `${diagnostics.measuredFps.toFixed(1)}`
        : 'Sampling…';

  return (
    <div
      data-testid="fps-overlay"
      data-dimmed={dimmed ? 'true' : 'false'}
      tabIndex={0}
      onFocus={() => setDimmed(false)}
      onPointerEnter={() => setDimmed(false)}
      aria-label="Frame rate monitor"
      className={`pointer-events-auto select-none rounded-lg bg-[#0F172A]/90 backdrop-blur-md border border-[rgba(186,230,253,0.16)] px-3 py-2 text-xs font-mono tabular-nums text-[#F8FAFC] shadow-lg transition-opacity duration-300 ${
        dimmed ? 'opacity-45 hover:opacity-95 focus:opacity-95' : 'opacity-95'
      }`}
    >
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[11px] text-[#94A3B8] font-sans">Measured FPS</span>
        <span className="text-sm font-semibold text-[#BAE6FD]">{measuredLabel}</span>
      </div>
      <div className="mt-1 flex items-center gap-2 text-[11px] text-[#CBD5E1]">
        <span>
          Source {diagnostics.sourceFps !== null ? `${diagnostics.sourceFps} fps` : '—'}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Display {diagnostics.displayHz !== null ? `${diagnostics.displayHz} Hz` : '—'}
        </span>
      </div>
      <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#94A3B8]">
        <span>Presented {diagnostics.framesPresented}</span>
        <span aria-hidden="true">·</span>
        <span>Dropped {diagnostics.framesDropped}</span>
      </div>
    </div>
  );
};

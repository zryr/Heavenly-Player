import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Download,
  FilePlus2,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Search,
  Subtitles,
  Undo2,
  X,
} from 'lucide-react';
import { formatPreciseTime, formatSignedMs, subtitleRoleLabel } from '../../lib/format';
import { resolveTablistNavigationIndex } from '../../lib/layoutTransitionLogic';
import {
  buildSubtitleExportFilename,
  computeAlignedSubtitleDelayMs,
  exportCuesToSrt,
  exportCuesToVtt,
  filterTranscriptCues,
  findPrimaryActiveCueIndex,
  splitTranscriptMatchSegments,
  type SubtitleExportFormat,
} from '../../lib/subtitleLogic';
import {
  DEFAULT_SUBTITLE_APPEARANCE,
  isDefaultSubtitleAppearance,
  MAX_SUBTITLE_FONT_SCALE_PCT,
  MIN_SUBTITLE_FONT_SCALE_PCT,
  SUBTITLE_FONT_SCALE_STEP_PCT,
} from '../../lib/subtitleStyleLogic';
import type {
  MediaSubtitleTrack,
  SubtitleAppearanceSettings,
  SubtitleBackgroundStyle,
  SubtitleRenderMode,
  SubtitleVerticalPosition,
  TranscriptCue,
} from '../../types/player';

export type SubtitleMenuView = 'tracks' | 'transcript';

interface SubtitleMenuProps {
  initialView?: SubtitleMenuView;
  tracks: MediaSubtitleTrack[];
  activeTrackId: string | null;
  cues: TranscriptCue[];
  currentTime: number;
  libassEnabled: boolean;
  renderMode: SubtitleRenderMode;
  embeddedFonts: string[];
  subtitleDelayMs: number;
  appearance: SubtitleAppearanceSettings;
  videoFileName?: string;
  autoOpenedNotice?: string | null;
  onSelectTrack: (trackId: string | null) => void;
  onToggleLibass: (enabled: boolean) => void;
  onSubtitleDelayChange: (ms: number) => void;
  onAppearanceChange: (next: SubtitleAppearanceSettings) => void;
  onAddExternalFile: (file: File) => void;
  onSeek: (timeSec: number) => void;
}

/**
 * Unified Subtitles popup combining Tracks & Timing with the Transcript & Alignment subview:
 * - Carries forward the exact active track and signed subtitle offset seamlessly between views.
 * - Eliminates any duplicate top-level Transcript toolbar button or separate drawer.
 * - Adapts cleanly between desktop popover and touch sheet via OverlayShell.
 */
export const SubtitleMenu: React.FC<SubtitleMenuProps> = ({
  initialView = 'tracks',
  tracks,
  activeTrackId,
  cues,
  currentTime,
  libassEnabled,
  renderMode,
  embeddedFonts,
  subtitleDelayMs,
  appearance,
  videoFileName,
  autoOpenedNotice,
  onSelectTrack,
  onToggleLibass,
  onSubtitleDelayChange,
  onAppearanceChange,
  onAddExternalFile,
  onSeek,
}) => {
  const [view, setView] = useState<SubtitleMenuView>(initialView);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Transcript subview state
  const [autoFollow, setAutoFollow] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [capturedMomentSec, setCapturedMomentSec] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<number[]>([]);
  const [lastAlignSummary, setLastAlignSummary] = useState<string | null>(null);
  const [exportedFormat, setExportedFormat] = useState<SubtitleExportFormat | null>(null);
  const exportTimerRef = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tabButtonRefs = useRef<Record<SubtitleMenuView, HTMLButtonElement | null>>({
    tracks: null,
    transcript: null,
  });

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) ?? null,
    [tracks, activeTrackId]
  );

  const delaySec = subtitleDelayMs / 1000;
  const activeIdx = useMemo(
    () => findPrimaryActiveCueIndex(cues, currentTime, delaySec),
    [cues, currentTime, delaySec]
  );

  const filteredCues = useMemo(
    () => filterTranscriptCues(cues, search, delaySec),
    [cues, search, delaySec]
  );
  const isFilteringTranscript = search.trim().length > 0;

  useEffect(() => {
    if (view !== 'transcript' || !autoFollow || activeIdx < 0 || search.trim().length > 0) return;
    const cue = cues[activeIdx];
    if (!cue) return;
    const row = rowRefs.current[cue.id];
    const container = listRef.current;
    if (row && container) {
      const targetTop = row.offsetTop - container.clientHeight / 2 + row.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: 'smooth',
      });
    }
  }, [view, autoFollow, activeIdx, cues, search]);

  const renderModeDescription = (() => {
    switch (renderMode) {
      case 'libass-wasm':
        return embeddedFonts.length > 0
          ? `libass WASM · ${embeddedFonts.length} embedded font${embeddedFonts.length === 1 ? '' : 's'}`
          : 'libass WASM · default font fallback';
      case 'basic-text':
        return libassEnabled ? 'Basic text overlay · waiting for styled rendering' : 'Basic text overlay (libass off)';
      case 'image':
        return 'Image-based track (no text transcript)';
      case 'unavailable':
        return 'libass unavailable — readable text fallback';
      default:
        return 'Subtitles off';
    }
  })();

  const handleAlignCue = (cue: TranscriptCue) => {
    const targetTime = capturedMomentSec !== null ? capturedMomentSec : currentTime;
    const nextOffset = computeAlignedSubtitleDelayMs(targetTime, cue.start);
    setUndoStack((prev) => [...prev.slice(-9), subtitleDelayMs]);
    onSubtitleDelayChange(nextOffset);
    setSelectedCueId(cue.id);
    setCapturedMomentSec(null);
    setLastAlignSummary(
      `Aligned to ${formatPreciseTime(targetTime)} → ${formatSignedMs(nextOffset)}`
    );
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    onSubtitleDelayChange(previous);
    setLastAlignSummary(`Reverted offset to ${formatSignedMs(previous)}`);
  };

  const handleResetOffset = () => {
    if (subtitleDelayMs === 0) return;
    setUndoStack((prev) => [...prev.slice(-9), subtitleDelayMs]);
    onSubtitleDelayChange(0);
    setLastAlignSummary('Reset subtitle offset to 0 ms');
  };

  useEffect(() => {
    return () => {
      if (exportTimerRef.current !== null) {
        window.clearTimeout(exportTimerRef.current);
      }
    };
  }, []);

  const handleExportSyncedSubtitles = (format: SubtitleExportFormat) => {
    if (cues.length === 0 || activeTrack?.isImageBased) return;
    const content =
      format === 'srt' ? exportCuesToSrt(cues, delaySec) : exportCuesToVtt(cues, delaySec);
    if (!content.trim()) return;

    const filename = buildSubtitleExportFilename(
      activeTrack?.label,
      videoFileName,
      format,
      subtitleDelayMs
    );
    const mimeType =
      format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8';
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setExportedFormat(format);
    if (exportTimerRef.current !== null) {
      window.clearTimeout(exportTimerRef.current);
    }
    exportTimerRef.current = window.setTimeout(() => {
      setExportedFormat(null);
      exportTimerRef.current = null;
    }, 2200);
  };

  const handleReplayPassage = () => {
    const anchor = capturedMomentSec !== null ? capturedMomentSec : currentTime;
    onSeek(Math.max(0, anchor - 3.5));
  };

  return (
    <div className="space-y-4 text-sm" data-testid="subtitle-menu">
      {autoOpenedNotice && (
        <div className="rounded-lg bg-[#38BDF8]/12 border border-[#38BDF8]/30 px-3 py-2.5 text-xs text-[#BAE6FD]">
          {autoOpenedNotice}
        </div>
      )}

      {/* Subview switcher: Tracks & Timing | Transcript & Align */}
      <div
        role="tablist"
        aria-label="Subtitle menu sections"
        onKeyDown={(e) => {
          const order: SubtitleMenuView[] = ['tracks', 'transcript'];
          const nextIdx = resolveTablistNavigationIndex(order.indexOf(view), order.length, e.key);
          if (nextIdx === null) return;
          e.preventDefault();
          const nextView = order[nextIdx];
          setView(nextView);
          tabButtonRefs.current[nextView]?.focus();
        }}
        className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#030712]/65 border border-[rgba(186,230,253,0.08)]"
      >
        <button
          ref={(el) => {
            tabButtonRefs.current.tracks = el;
          }}
          type="button"
          role="tab"
          tabIndex={view === 'tracks' ? 0 : -1}
          aria-selected={view === 'tracks'}
          data-testid="subtitle-tab-tracks"
          onClick={() => setView('tracks')}
          className={`min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            view === 'tracks'
              ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
              : 'text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#1E293B]'
          }`}
        >
          <Subtitles className="w-3.5 h-3.5" />
          Tracks & Timing
        </button>
        <button
          ref={(el) => {
            tabButtonRefs.current.transcript = el;
          }}
          type="button"
          role="tab"
          tabIndex={view === 'transcript' ? 0 : -1}
          aria-selected={view === 'transcript'}
          data-testid="subtitle-tab-transcript"
          onClick={() => setView('transcript')}
          className={`min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            view === 'transcript'
              ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
              : 'text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#1E293B]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Transcript & Align
          {cues.length > 0 && (
            <span
              className={`ml-0.5 text-[10px] font-mono ${
                view === 'transcript' ? 'text-[#030712]/75' : 'text-[#94A3B8]'
              }`}
            >
              ({cues.length})
            </span>
          )}
        </button>
      </div>

      {/* ==================== TRACKS & TIMING VIEW ==================== */}
      {view === 'tracks' && (
        <div className="space-y-5">
          {/* Track List */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-medium text-[#CBD5E1]">Subtitle tracks</h3>
              <span className="text-[11px] text-[#94A3B8]">{renderModeDescription}</span>
            </div>

            <div className="space-y-1">
              <button
                type="button"
                onClick={() => onSelectTrack(null)}
                aria-pressed={activeTrackId === null}
                className={`w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center justify-between text-left transition-colors ${
                  activeTrackId === null
                    ? 'bg-[#38BDF8]/16 text-[#F8FAFC] ring-1 ring-inset ring-[#38BDF8]/30'
                    : 'hover:bg-[#1E293B] text-[#CBD5E1]'
                }`}
              >
                <span className="font-medium">Off</span>
                {activeTrackId === null && <Check className="w-4 h-4 text-[#38BDF8]" />}
              </button>

              {tracks.length === 0 ? (
                <p className="text-xs text-[#94A3B8] px-1 py-2">
                  No embedded subtitle tracks in this file. Load a local ASS, SRT, or VTT file below.
                </p>
              ) : (
                tracks.map((track) => {
                  const role = subtitleRoleLabel(track.role);
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onSelectTrack(track.id)}
                      aria-pressed={track.active}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                        track.active
                          ? 'bg-[#38BDF8]/16 text-[#F8FAFC] ring-1 ring-inset ring-[#38BDF8]/30'
                          : 'hover:bg-[#1E293B] text-[#CBD5E1]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{track.label}</div>
                        <div className="text-xs text-[#94A3B8] flex items-center gap-1.5 mt-0.5">
                          <span>{track.languageLabel}</span>
                          {role && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{role}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{track.format.toUpperCase()}</span>
                        </div>
                      </div>
                      {track.active && <Check className="w-4 h-4 text-[#38BDF8] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>

            {/* External subtitle loader */}
            <div className="mt-3">
              <input
                ref={fileInputRef}
                type="file"
                data-testid="external-subtitle-input"
                accept=".ass,.ssa,.srt,.vtt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onAddExternalFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                Load local .ass / .srt / .vtt file
              </button>
            </div>
          </section>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* libass Styled Rendering Toggle */}
          <section className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium text-[#F8FAFC]">Styled ASS rendering (libass)</h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Renders positioned signs, styling, and attached Matroska fonts via WebAssembly.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={libassEnabled}
              aria-label="Toggle libass styled subtitle rendering"
              onClick={() => onToggleLibass(!libassEnabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                libassEnabled ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                  libassEnabled ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                }`}
              />
            </button>
          </section>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Signed Subtitle Delay */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-xs font-medium text-[#CBD5E1]">Subtitle timing offset</h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Saved per file and track. Positive shows cues later.
                </p>
              </div>
              <span
                data-testid="subtitle-delay-value"
                className="text-xs font-mono tabular-nums font-medium text-[#BAE6FD] whitespace-nowrap"
              >
                {formatSignedMs(subtitleDelayMs)}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {[-250, -50, 0, 50, 250].map((step) => (
                <button
                  key={step}
                  type="button"
                  disabled={step === 0 && subtitleDelayMs === 0}
                  onClick={() =>
                    onSubtitleDelayChange(step === 0 ? 0 : subtitleDelayMs + step)
                  }
                  className="min-h-[38px] rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-35 text-xs font-mono tabular-nums text-[#E2E8F0] transition-colors"
                >
                  {step === 0 ? 'Reset' : step > 0 ? `+${step}` : `${step}`}
                </button>
              ))}
            </div>

            <input
              type="range"
              min={-5000}
              max={5000}
              step={25}
              value={Math.max(-5000, Math.min(5000, subtitleDelayMs))}
              onChange={(e) => onSubtitleDelayChange(Number(e.target.value))}
              data-testid="subtitle-delay-slider"
              aria-label="Subtitle timing offset in milliseconds"
              className="hp-slider w-full mt-2"
            />
          </section>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Text Subtitle Appearance (SRT / VTT / plain-text overlay) */}
          <section className="space-y-3" data-testid="subtitle-appearance-section">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-medium text-[#CBD5E1]">Subtitle appearance</h3>
                <p className="text-[11px] text-[#94A3B8]">
                  {renderMode === 'libass-wasm'
                    ? 'Size and position adjust bottom-center dialogue. Positioned signs, songs and drawings keep their original styling.'
                    : 'Controls size, contrast backdrop, and placement for text subtitles.'}
                </p>
              </div>
              {!isDefaultSubtitleAppearance(appearance) && (
                <button
                  type="button"
                  data-testid="subtitle-appearance-reset-btn"
                  onClick={() => onAppearanceChange({ ...DEFAULT_SUBTITLE_APPEARANCE })}
                  className="min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[11px] font-medium text-[#BAE6FD] inline-flex items-center gap-1 shrink-0 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>

            {/* Font size scale */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="subtitle-font-scale-slider" className="text-[#94A3B8]">
                  Text size
                </label>
                <span
                  data-testid="subtitle-font-scale-value"
                  className="font-mono tabular-nums font-medium text-[#BAE6FD]"
                >
                  {appearance.fontScalePct}%
                </span>
              </div>
              <input
                id="subtitle-font-scale-slider"
                data-testid="subtitle-font-scale-slider"
                type="range"
                min={MIN_SUBTITLE_FONT_SCALE_PCT}
                max={MAX_SUBTITLE_FONT_SCALE_PCT}
                step={SUBTITLE_FONT_SCALE_STEP_PCT}
                value={appearance.fontScalePct}
                onChange={(e) =>
                  onAppearanceChange({
                    ...appearance,
                    fontScalePct: Number(e.target.value),
                  })
                }
                className="hp-slider w-full"
              />
            </div>

            {/* Background style */}
            <div className="space-y-1.5">
              <span className="block text-xs text-[#94A3B8]">Backdrop style {renderMode === 'libass-wasm' && '(plain text only)'}</span>
              <div
                role="group"
                aria-label="Subtitle backdrop style"
                className="grid grid-cols-3 gap-1.5"
              >
                {(
                  [
                    { id: 'translucent', label: 'Soft box' },
                    { id: 'outline', label: 'Outline' },
                    { id: 'solid', label: 'Solid box' },
                  ] as Array<{ id: SubtitleBackgroundStyle; label: string }>
                ).map((opt) => {
                  const active = appearance.backgroundStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`subtitle-bg-${opt.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        onAppearanceChange({
                          ...appearance,
                          backgroundStyle: opt.id,
                        })
                      }
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/40'
                          : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Vertical placement */}
            <div className="space-y-1.5">
              <span className="block text-xs text-[#94A3B8]">Vertical placement</span>
              <div
                role="group"
                aria-label="Subtitle vertical placement"
                className="grid grid-cols-3 gap-1.5"
              >
                {(
                  [
                    { id: 'low', label: 'Low' },
                    { id: 'standard', label: 'Standard' },
                    { id: 'raised', label: 'Raised' },
                  ] as Array<{ id: SubtitleVerticalPosition; label: string }>
                ).map((opt) => {
                  const active = appearance.position === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`subtitle-pos-${opt.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        onAppearanceChange({
                          ...appearance,
                          position: opt.id,
                        })
                      }
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/40'
                          : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== TRANSCRIPT & ALIGNMENT SUBVIEW ==================== */}
      {view === 'transcript' && (
        <div className="space-y-3" data-testid="transcript-subview">
          {/* Active track & carried-forward offset header */}
          <div className="rounded-xl bg-[#030712]/55 border border-[rgba(186,230,253,0.10)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="text-[#94A3B8] truncate block">
                  {activeTrack ? activeTrack.label : 'No track selected'}
                </span>
                <span className="text-[#94A3B8]">
                  Offset:{' '}
                  <strong
                    data-testid="transcript-offset-value"
                    className="font-mono tabular-nums text-[#BAE6FD]"
                  >
                    {formatSignedMs(subtitleDelayMs)}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleReplayPassage}
                  title="Replay the last 3.5 seconds"
                  className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] text-xs text-[#E2E8F0] inline-flex items-center gap-1"
                >
                  <Play className="w-3 h-3" />
                  3.5s
                </button>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  aria-label="Undo last alignment change"
                  className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] disabled:opacity-35 text-xs text-[#E2E8F0] inline-flex items-center gap-1"
                >
                  <Undo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={handleResetOffset}
                  disabled={subtitleDelayMs === 0}
                  aria-label="Reset subtitle offset"
                  className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] disabled:opacity-35 text-xs text-[#E2E8F0] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  data-testid="transcript-pin-moment-btn"
                  onClick={() => setCapturedMomentSec(currentTime)}
                  className="min-h-[34px] px-2.5 rounded-md bg-[#38BDF8]/16 hover:bg-[#38BDF8]/24 text-[#BAE6FD] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Crosshair className="w-3.5 h-3.5 shrink-0" />
                  {capturedMomentSec !== null
                    ? `Pinned ${formatPreciseTime(capturedMomentSec)}`
                    : `Pin moment (${formatPreciseTime(currentTime)})`}
                </button>
                {capturedMomentSec !== null && (
                  <button
                    type="button"
                    data-testid="transcript-clear-pin-btn"
                    onClick={() => setCapturedMomentSec(null)}
                    aria-label="Clear pinned moment"
                    title="Clear pinned moment"
                    className="min-h-[34px] min-w-[34px] rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#94A3B8] hover:text-[#F8FAFC] inline-flex items-center justify-center transition-colors shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setAutoFollow((v) => !v)}
                aria-pressed={autoFollow}
                className={`min-h-[34px] px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors shrink-0 ${
                  autoFollow
                    ? 'bg-[#1E293B] text-[#F8FAFC]'
                    : 'bg-[#0F172A] text-[#94A3B8]'
                }`}
              >
                {autoFollow ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {autoFollow ? 'Follow' : 'Paused'}
              </button>
            </div>

            {lastAlignSummary && (
              <p className="text-[11px] text-[#BAE6FD] font-mono tabular-nums">
                {lastAlignSummary}
              </p>
            )}

            <div className="space-y-1">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && search.length > 0) {
                      e.preventDefault();
                      e.stopPropagation();
                      setSearch('');
                    } else if (e.key === 'Enter' && isFilteringTranscript && filteredCues.length > 0) {
                      e.preventDefault();
                      const first = filteredCues[0];
                      setSelectedCueId(first.id);
                      onSeek(Math.max(0, first.start + delaySec));
                    }
                  }}
                  placeholder="Filter dialogue, speaker, or time…"
                  aria-label="Filter transcript lines"
                  data-testid="transcript-search-input"
                  className="w-full h-9 pl-8 pr-8 rounded-lg bg-[#030712]/70 border border-[rgba(186,230,253,0.14)] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/35 focus:border-[#38BDF8]/75 text-xs text-[#F8FAFC] placeholder:text-[#64748B] transition-colors"
                />
                {search && (
                  <button
                    type="button"
                    data-testid="transcript-search-clear-btn"
                    onClick={() => {
                      setSearch('');
                      searchInputRef.current?.focus({ preventScroll: true });
                    }}
                    aria-label="Clear transcript filter"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {isFilteringTranscript && cues.length > 0 && (
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8] px-0.5">
                  <span data-testid="transcript-match-count" className="font-mono tabular-nums">
                    {filteredCues.length} / {cues.length} lines
                  </span>
                  {filteredCues.length > 0 && (
                    <span className="text-[#64748B]">Enter jumps to first match</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Scrollable Cue List */}
          <div
            ref={listRef}
            onWheel={() => {
              if (autoFollow) setAutoFollow(false);
            }}
            onTouchMove={() => {
              if (autoFollow) setAutoFollow(false);
            }}
            className="max-h-[46dvh] overflow-y-auto hp-scroll space-y-1.5 pr-1"
          >
            {!activeTrack ? (
              <div className="py-10 text-center text-xs text-[#94A3B8] px-4">
                Select a subtitle track or load a local ASS/SRT/VTT file in Tracks & Timing to browse and align dialogue.
              </div>
            ) : activeTrack.isImageBased ? (
              <div className="py-10 text-center text-xs text-[#94A3B8] px-4 space-y-1.5">
                <p className="text-sm text-[#E2E8F0] font-medium">Image-based subtitle track</p>
                <p>
                  Bitmap subtitle tracks cannot be converted into text lines. Adjust timing offsets in Tracks & Timing or load an external text subtitle.
                </p>
              </div>
            ) : filteredCues.length === 0 ? (
              <div
                data-testid="transcript-search-empty"
                className="py-10 text-center text-xs text-[#94A3B8] px-4 space-y-2.5"
              >
                <p>
                  {cues.length === 0
                    ? 'No text cues parsed for this track yet.'
                    : `No dialogue lines match "${search.trim()}".`}
                </p>
                {isFilteringTranscript && (
                  <button
                    type="button"
                    data-testid="transcript-search-reset-btn"
                    onClick={() => {
                      setSearch('');
                      searchInputRef.current?.focus({ preventScroll: true });
                    }}
                    className="min-h-[32px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
                  >
                    Clear filter
                  </button>
                )}
              </div>
            ) : (
              filteredCues.map((cue) => {
                const isActive = cues[activeIdx]?.id === cue.id;
                const isSelected = selectedCueId === cue.id;
                const effectiveStart = Math.max(0, cue.start + delaySec);
                const textSegments = isFilteringTranscript
                  ? splitTranscriptMatchSegments(cue.text, search)
                  : null;
                const speakerSegments =
                  isFilteringTranscript && cue.speaker
                    ? splitTranscriptMatchSegments(cue.speaker, search)
                    : null;

                return (
                  <div
                    key={cue.id}
                    ref={(el) => {
                      rowRefs.current[cue.id] = el;
                    }}
                    className={`rounded-lg px-2.5 py-2 transition-colors border ${
                      isActive
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40'
                        : isSelected
                          ? 'bg-[#1E293B] border-[rgba(186,230,253,0.20)]'
                          : 'bg-[#030712]/35 border-transparent hover:bg-[#1E293B]/65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCueId(cue.id);
                          onSeek(effectiveStart);
                        }}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#94A3B8]">
                          <span className={isActive ? 'text-[#BAE6FD] font-medium' : ''}>
                            {formatPreciseTime(effectiveStart)}
                          </span>
                          {cue.speaker && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans truncate text-[#CBD5E1]">
                                {speakerSegments
                                  ? speakerSegments.map((seg, i) =>
                                      seg.matched ? (
                                        <mark
                                          key={i}
                                          className="bg-[#38BDF8]/28 text-[#F8FAFC] rounded-sm px-0.5 font-semibold"
                                        >
                                          {seg.text}
                                        </mark>
                                      ) : (
                                        <React.Fragment key={i}>{seg.text}</React.Fragment>
                                      )
                                    )
                                  : cue.speaker}
                              </span>
                            </>
                          )}
                        </div>
                        <p
                          className={`mt-0.5 text-xs leading-snug whitespace-pre-line break-words ${
                            isActive ? 'text-[#F8FAFC] font-medium' : 'text-[#CBD5E1]'
                          }`}
                        >
                          {textSegments
                            ? textSegments.map((seg, i) =>
                                seg.matched ? (
                                  <mark
                                    key={i}
                                    className="bg-[#38BDF8]/28 text-[#F8FAFC] rounded-sm px-0.5 font-semibold"
                                  >
                                    {seg.text}
                                  </mark>
                                ) : (
                                  <React.Fragment key={i}>{seg.text}</React.Fragment>
                                )
                              )
                            : cue.text}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAlignCue(cue)}
                        aria-label={`Align line "${cue.text.slice(0, 30)}" to current moment`}
                        className="min-h-[32px] px-2 rounded-md bg-[#1E293B] hover:bg-[#38BDF8]/24 text-[11px] font-medium text-[#BAE6FD] whitespace-nowrap shrink-0 transition-colors"
                      >
                        Align here
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Synced Subtitle Export strip (.srt / .vtt) */}
          {activeTrack && !activeTrack.isImageBased && cues.length > 0 && (
            <div
              data-testid="subtitle-export-bar"
              className="flex items-center justify-between gap-2 rounded-xl bg-[#030712]/55 border border-[rgba(186,230,253,0.10)] px-3 py-2 text-xs"
            >
              <span className="text-[#94A3B8] truncate">
                {subtitleDelayMs !== 0
                  ? `Export synced (${formatSignedMs(subtitleDelayMs)})`
                  : 'Export subtitle track'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="subtitle-export-srt-btn"
                  onClick={() => handleExportSyncedSubtitles('srt')}
                  className="min-h-[30px] px-2.5 rounded-md bg-[#1E293B] hover:bg-[#38BDF8]/20 text-[11px] font-mono font-medium text-[#BAE6FD] inline-flex items-center gap-1 transition-colors"
                >
                  {exportedFormat === 'srt' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      .srt
                    </>
                  ) : (
                    <>
                      <Download className="w-3 h-3" />
                      .srt
                    </>
                  )}
                </button>
                <button
                  type="button"
                  data-testid="subtitle-export-vtt-btn"
                  onClick={() => handleExportSyncedSubtitles('vtt')}
                  className="min-h-[30px] px-2.5 rounded-md bg-[#1E293B] hover:bg-[#38BDF8]/20 text-[11px] font-mono font-medium text-[#BAE6FD] inline-flex items-center gap-1 transition-colors"
                >
                  {exportedFormat === 'vtt' ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      .vtt
                    </>
                  ) : (
                    <>
                      <Download className="w-3 h-3" />
                      .vtt
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

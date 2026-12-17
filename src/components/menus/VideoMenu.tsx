import { RefreshPictureButton } from '../RefreshPictureButton';
import { VideoColorTransfer } from '../VideoColorTransfer';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  ChevronDown,
  Columns2,
  Cpu,
  Eye,
  Film,
  Home,
  Maximize2,
  Minus,
  Moon,
  Pause,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  StepBack,
  StepForward,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ANIME4K_MODE_OPTIONS } from '../../lib/anime4kChain';
import {
  BUILT_IN_VISUAL_PRESETS,
  buildVideoColorFilterCss,
  createCustomVisualPreset,
  deleteCustomPresetList,
  renameCustomPresetList,
  resolveCustomPresetApplication,
  updateCustomPresetList,
} from '../../lib/colorPresetLogic';
import { formatTime } from '../../lib/format';
import {
  DRAWER_CONTENT_SPRING,
  LAYOUT_SETTLE_EASE,
  resolveTablistNavigationIndex,
} from '../../lib/layoutTransitionLogic';
import { ALL_PLAYBACK_RATES } from '../../lib/playbackRateLogic';
import { getAbLoopPhase, type AbLoopState } from '../../lib/playbackToolsLogic';
import {
  clampSleepMinutes,
  formatSleepTimerCountdown,
  formatSleepTriggerClockTime,
  getSleepTimerProgress,
  normalizeSleepAction,
  SLEEP_MAX_MINUTES,
  SLEEP_MIN_MINUTES,
  SLEEP_TIMER_PRESETS,
  type SleepTimerAction,
  type SleepTimerOptions,
  type SleepTimerState,
} from '../../lib/sleepTimerLogic';
import type {
  Anime4KMode,
  Anime4KQuality,
  Anime4KStatus,
  CustomVisualPreset,
  EngineKind,
  VideoColorSettings,
  VideoFitMode,
  VideoPreference,
} from '../../types/player';

function shaderLabel(mode: Anime4KMode, quality: Anime4KQuality): string {
  if (mode === 'off') return 'Off';
  if (mode === 'lite') return 'Lite';
  return `Mode ${mode} · ${quality === 'high' ? 'VL' : 'M'}`;
}

type VideoMenuTabId = 'shaders' | 'presets' | 'adjust' | 'framing';

interface VideoMenuProps {
  videoPref: VideoPreference;
  engine: EngineKind;
  actualPlaybackRate: number;
  maxPlaybackRate: number;
  temporaryPlaybackRate: number | null;
  anime4kMode: Anime4KMode;
  anime4kQuality: Anime4KQuality;
  anime4kStatus: Anime4KStatus;
  anime4kNote?: string;
  webgl2Supported: boolean;
  compareBypass: boolean;
  splitCompareActive?: boolean;
  abLoop: AbLoopState;
  repeatVideo: boolean;
  abLoopShortcutLabel?: string;
  frameStepBackShortcutLabel?: string;
  frameStepForwardShortcutLabel?: string;
  captureFrameShortcutLabel?: string;
  getRawVideoSource: () => HTMLVideoElement | HTMLCanvasElement | null;
  onToggleCompare: () => void;
  onToggleSplitCompare?: () => void;
  onReloadPicture?: () => void;
  onRefreshPicture?: () => void;
  onResetVisuals: () => void;
  onUpdateVideoPref: (updater: (prev: VideoPreference) => VideoPreference) => void;
  onPlaybackRateChange: (rate: number) => void;
  onAnime4KChange: (mode: Anime4KMode, quality: Anime4KQuality) => void;
  onZoomDragChange?: (dragging: boolean) => void;
  onSetAbLoopStart: () => void;
  onSetAbLoopEnd: () => void;
  onClearAbLoop: () => void;
  onToggleRepeatVideo: () => void;
  onFrameStep: (direction: -1 | 1) => void;
  onCaptureFrame: () => void;
  sleepTimer?: SleepTimerState;
  sleepTimerLabel?: string | null;
  sleepClockMs?: number;
  initialSleepMenuOpen?: boolean;
  onSelectSleepTimer?: (minutes: number | 'episode' | null) => void;
  onAdjustSleepTimer?: (deltaMinutes: number) => void;
  onUpdateSleepTimerOptions?: (patch: SleepTimerOptions) => void;
}

const FIT_MODES: Array<{ id: VideoFitMode; label: string }> = [
  { id: 'fit', label: 'Fit' },
  { id: 'fill', label: 'Fill' },
  { id: 'stretch', label: 'Stretch' },
  { id: 'zoom', label: 'Zoom' },
];

const ROTATIONS: Array<0 | 90 | 180 | 270> = [0, 90, 180, 270];

export const VideoMenu: React.FC<VideoMenuProps> = ({
  videoPref,
  engine,
  actualPlaybackRate,
  maxPlaybackRate,
  temporaryPlaybackRate,
  anime4kMode,
  anime4kQuality,
  anime4kStatus,
  anime4kNote,
  webgl2Supported,
  compareBypass,
  splitCompareActive = false,
  abLoop,
  repeatVideo,
  abLoopShortcutLabel,
  frameStepBackShortcutLabel,
  frameStepForwardShortcutLabel,
  captureFrameShortcutLabel,
  getRawVideoSource,
  onToggleCompare,
  onToggleSplitCompare,
  onRefreshPicture,
  onReloadPicture,
  onResetVisuals,
  onUpdateVideoPref,
  onPlaybackRateChange,
  onAnime4KChange,
  onZoomDragChange,
  onSetAbLoopStart,
  onSetAbLoopEnd,
  onClearAbLoop,
  onToggleRepeatVideo,
  onFrameStep,
  onCaptureFrame,
  sleepTimer,
  sleepTimerLabel = null,
  sleepClockMs = Date.now(),
  initialSleepMenuOpen = false,
  onSelectSleepTimer,
  onAdjustSleepTimer,
  onUpdateSleepTimerOptions,
}) => {
  const [tab, setTab] = useState<VideoMenuTabId>('shaders');
  const [sleepMenuOpen, setSleepMenuOpen] = useState(initialSleepMenuOpen);
  const [customSleepMinutes, setCustomSleepMinutes] = useState('25');
  const [thumbnailUrl, setThumbnailUrl] = useState<string | null>(null);
  const [newPresetName, setNewPresetName] = useState('');
  const abPhase = getAbLoopPhase(abLoop);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [presetNotice, setPresetNotice] = useState<string | null>(null);
  const tabButtonRefs = useRef<Partial<Record<VideoMenuTabId, HTMLButtonElement | null>>>({});
  const menuTopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialSleepMenuOpen) {
      setSleepMenuOpen(true);
    }
  }, [initialSleepMenuOpen]);

  const sleepActive = Boolean(sleepTimer && sleepTimer.mode !== 'off');
  const sleepAction: SleepTimerAction = normalizeSleepAction(sleepTimer?.action);
  const sleepFadeAudio = sleepTimer?.fadeAudio ?? true;
  const sleepCountdownText = useMemo(
    () => (sleepTimer ? formatSleepTimerCountdown(sleepTimer, sleepClockMs) : 'Off'),
    [sleepTimer, sleepClockMs]
  );
  const sleepProgress = useMemo(
    () => (sleepTimer ? getSleepTimerProgress(sleepTimer, sleepClockMs) : null),
    [sleepTimer, sleepClockMs]
  );
  const sleepTriggerClock = useMemo(
    () => (sleepTimer ? formatSleepTriggerClockTime(sleepTimer) : null),
    [sleepTimer]
  );

  const handleApplyCustomSleep = () => {
    if (!onSelectSleepTimer) return;
    const parsed = Number.parseInt(customSleepMinutes.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < SLEEP_MIN_MINUTES) return;
    const clamped = clampSleepMinutes(parsed);
    setCustomSleepMinutes(String(clamped));
    onSelectSleepTimer(clamped);
  };

  // Capture ONE single-frame thumbnail once when opening Presets (reused across all preset cards;
  // never decodes continuously per preset)
  useEffect(() => {
    if (tab !== 'presets' || thumbnailUrl) return;
    const src = getRawVideoSource();
    if (!src) return;
    const srcW = src instanceof HTMLVideoElement ? src.videoWidth : src.width;
    const srcH = src instanceof HTMLVideoElement ? src.videoHeight : src.height;
    if (srcW <= 0 || srcH <= 0) return;

    try {
      const thumbW = 192;
      const thumbH = Math.max(80, Math.round((thumbW * srcH) / srcW));
      const c = document.createElement('canvas');
      c.width = thumbW;
      c.height = thumbH;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(src, 0, 0, thumbW, thumbH);
      setThumbnailUrl(c.toDataURL('image/jpeg', 0.78));
    } catch {
      // Ignore if frame not ready
    }
  }, [tab, thumbnailUrl, getRawVideoSource]);

  const activePresetLabel = useMemo(() => {
    const builtIn = BUILT_IN_VISUAL_PRESETS.find((p) => p.id === videoPref.color.preset);
    if (builtIn) return builtIn.name;
    const custom = videoPref.customPresets.find((p) => p.id === videoPref.color.preset);
    if (custom) return custom.name;
    return 'Custom';
  }, [videoPref.color.preset, videoPref.customPresets]);

  const applyBuiltInPreset = (presetId: string) => {
    const preset = BUILT_IN_VISUAL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setPresetNotice(null);

    onUpdateVideoPref((prev) => ({
      ...prev,
      color: {
        preset: preset.id,
        ...preset.color,
      },
    }));

    // This look explicitly requests native resolution, even after a shader was selected.
    if (preset.id === 'anime-4k' && anime4kMode !== 'off') {
      onAnime4KChange('off', anime4kQuality);
    } else if (compareBypass) {
      onToggleCompare();
    }
  };

  const applyCustomPreset = (preset: CustomVisualPreset) => {
    const res = resolveCustomPresetApplication(preset, webgl2Supported);
    onUpdateVideoPref((prev) => ({
      ...prev,
      color: res.color,
    }));
    onAnime4KChange(res.shaderMode, res.shaderQuality);
    setPresetNotice(res.unavailableNotice);
  };

  const handleSaveCustomPreset = () => {
    const created = createCustomVisualPreset({
      name: newPresetName || `Look ${videoPref.customPresets.length + 1}`,
      shaderMode: anime4kMode,
      shaderQuality: anime4kQuality,
      color: {
        brightness: videoPref.color.brightness,
        contrast: videoPref.color.contrast,
        saturation: videoPref.color.saturation,
        gamma: videoPref.color.gamma,
        warmth: videoPref.color.warmth,
        hue: videoPref.color.hue,
      },
    });
    onUpdateVideoPref((prev) => ({
      ...prev,
      color: { ...prev.color, preset: created.id },
      customPresets: [created, ...prev.customPresets].slice(0, 24),
    }));
    setNewPresetName('');
    setPresetNotice(`Saved "${created.name}" (Shader: ${shaderLabel(created.shaderMode, created.shaderQuality)}).`);
  };

  const handleRenameCommit = (id: string) => {
    if (renameDraft.trim()) {
      onUpdateVideoPref((prev) => ({
        ...prev,
        customPresets: renameCustomPresetList(prev.customPresets, id, renameDraft),
      }));
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleUpdateCustomPreset = (preset: CustomVisualPreset) => {
    onUpdateVideoPref((prev) => ({
      ...prev,
      color: { ...prev.color, preset: preset.id },
      customPresets: updateCustomPresetList(prev.customPresets, preset.id, {
        shaderMode: anime4kMode,
        shaderQuality: anime4kQuality,
        color: {
          brightness: prev.color.brightness,
          contrast: prev.color.contrast,
          saturation: prev.color.saturation,
          gamma: prev.color.gamma,
          warmth: prev.color.warmth,
          hue: prev.color.hue,
        },
      }),
    }));
    setPresetNotice(`Updated "${preset.name}" with current shader and color settings.`);
  };

  const handleDeleteCustomPreset = (preset: CustomVisualPreset) => {
    onUpdateVideoPref((prev) => ({
      ...prev,
      color:
        prev.color.preset === preset.id
          ? { ...prev.color, preset: 'custom' }
          : prev.color,
      customPresets: deleteCustomPresetList(prev.customPresets, preset.id),
    }));
    if (renamingId === preset.id) {
      setRenamingId(null);
      setRenameDraft('');
    }
    setPresetNotice(`Deleted preset "${preset.name}".`);
  };

  const updateColorField = (
    field: keyof Omit<VideoColorSettings, 'preset'>,
    value: number
  ) => {
    if (compareBypass) onToggleCompare();
    onUpdateVideoPref((prev) => ({
      ...prev,
      color: {
        ...prev.color,
        preset: 'custom',
        [field]: value,
      },
    }));
  };

  const tabs: Array<{ id: VideoMenuTabId; label: string; icon: React.ReactNode }> = [
    { id: 'shaders', label: 'Shaders', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'presets', label: 'Presets', icon: <Film className="w-3.5 h-3.5" /> },
    { id: 'adjust', label: 'Adjust', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'framing', label: 'Framing', icon: <Maximize2 className="w-3.5 h-3.5" /> },
  ];

  return (
    <div ref={menuTopRef} className="flex flex-col gap-4 text-sm" data-testid="video-menu">
      {/* Sticky header: active Shader vs Visual Preset summary + Sleep Timer quick-settings + section tabs */}
      <div className="sticky -top-4 z-10 -mx-4 px-4 pt-1 pb-2.5 bg-[#0F172A]/95 backdrop-blur-md border-b border-[rgba(186,230,253,0.08)] space-y-2.5">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#030712]/65 border border-[rgba(186,230,253,0.10)] px-3 py-2 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-[#94A3B8] block">Shader</span>
              <span data-testid="active-shader-summary" className="font-mono font-medium text-[#BAE6FD] truncate block">
                {shaderLabel(anime4kMode, anime4kQuality)}
              </span>
            </div>
            <div className="h-6 w-px bg-[rgba(186,230,253,0.12)]" aria-hidden="true" />
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-[#94A3B8] block">Preset</span>
              <span data-testid="active-preset-summary" className="font-medium text-[#F8FAFC] truncate block">
                {activePresetLabel}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {compareBypass ? (
              <span
                data-testid="compare-active-badge"
                className="px-2 py-0.5 rounded-md bg-[#38BDF8]/20 text-[#BAE6FD] text-[11px] font-medium shrink-0"
              >
                Original
              </span>
            ) : splitCompareActive ? (
              <span
                data-testid="split-compare-active-badge"
                className="px-2 py-0.5 rounded-md bg-[#38BDF8]/20 text-[#BAE6FD] text-[11px] font-medium shrink-0"
              >
                Split
              </span>
            ) : null}
            {onSelectSleepTimer && (
              <button
                type="button"
                data-testid="video-sleep-quick-trigger"
                aria-expanded={sleepMenuOpen}
                aria-controls="video-sleep-quick-panel"
                onClick={() => {
                  setSleepMenuOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      menuTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                    return next;
                  });
                }}
                className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  sleepActive || sleepMenuOpen
                    ? 'bg-[#38BDF8]/18 border-[#38BDF8]/45 text-[#BAE6FD]'
                    : 'bg-[#1E293B]/80 border-[rgba(186,230,253,0.12)] text-[#CBD5E1] hover:bg-[#283548] hover:text-[#F8FAFC]'
                }`}
              >
                <Moon className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span data-testid="sleep-timer-status" className="font-mono tabular-nums">
                  {sleepTimerLabel || 'Sleep'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#94A3B8] transition-transform duration-200 ${
                    sleepMenuOpen ? 'rotate-180 text-[#BAE6FD]' : ''
                  }`}
                />
              </button>
            )}
          </div>
        </div>

        {/* Section tabs */}
        <div
          role="tablist"
          aria-label="Color, shaders, and framing sections"
          onKeyDown={(e) => {
            const currentIdx = tabs.findIndex((item) => item.id === tab);
            const nextIdx = resolveTablistNavigationIndex(currentIdx, tabs.length, e.key);
            if (nextIdx === null) return;
            e.preventDefault();
            const nextTab = tabs[nextIdx].id;
            setTab(nextTab);
            tabButtonRefs.current[nextTab]?.focus();
          }}
          className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#030712]/70 border border-[rgba(186,230,253,0.08)]"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabButtonRefs.current[t.id] = el;
                }}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                data-testid={`video-tab-${t.id}`}
                onClick={() => setTab(t.id)}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold shadow-sm'
                    : 'text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#1E293B]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Sleep Timer Quick-Settings Menu */}
      <AnimatePresence initial={false}>
        {onSelectSleepTimer && sleepMenuOpen && (
          <motion.section
            id="video-sleep-quick-panel"
            data-testid="video-sleep-quick-menu"
            aria-label="Sleep timer quick settings"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
            transition={{
              height: DRAWER_CONTENT_SPRING,
              y: DRAWER_CONTENT_SPRING,
              opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
            }}
            className="overflow-hidden"
          >
            <div className="rounded-xl bg-[#030712]/80 border border-[#38BDF8]/25 p-3 space-y-3">
              {/* Header & Active Countdown Readout */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Moon className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                    <h3 className="text-xs font-semibold text-[#F8FAFC]">
                      Sleep timer quick settings
                    </h3>
                  </div>
                  <p className="text-[11px] text-[#94A3B8] mt-0.5">
                    {sleepTimer?.mode === 'timed' && sleepTriggerClock
                      ? `${sleepAction === 'stop-home' ? 'Stops to Home' : 'Pauses'} at ${sleepTriggerClock}`
                      : sleepTimer?.mode === 'end-of-episode'
                        ? sleepAction === 'stop-home'
                          ? 'Stops and returns to Home when this episode ends'
                          : 'Pauses peacefully when this episode finishes'
                        : 'Configure a timed shutdown or pause at episode end.'}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="video-sleep-quick-close"
                  onClick={() => setSleepMenuOpen(false)}
                  aria-label="Collapse sleep timer quick settings"
                  className="min-h-[28px] min-w-[28px] rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] inline-flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Live Countdown + Quick +/- Adjustment Strip */}
              {sleepActive && (
                <div className="rounded-lg bg-[#0F172A]/90 border border-[rgba(186,230,253,0.12)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      data-testid="sleep-quick-countdown"
                      className="text-base font-mono font-semibold tabular-nums text-[#BAE6FD]"
                    >
                      {sleepCountdownText}
                    </span>
                    <div className="flex items-center gap-1">
                      {sleepTimer?.mode === 'timed' && onAdjustSleepTimer && (
                        <>
                          <button
                            type="button"
                            data-testid="sleep-adjust-minus5"
                            onClick={() => onAdjustSleepTimer(-5)}
                            aria-label="Subtract 5 minutes from sleep timer"
                            className="min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[11px] font-mono font-medium text-[#E2E8F0] inline-flex items-center gap-0.5 transition-colors whitespace-nowrap"
                          >
                            <Minus className="w-3 h-3" />
                            5m
                          </button>
                          <button
                            type="button"
                            data-testid="sleep-adjust-plus5"
                            onClick={() => onAdjustSleepTimer(5)}
                            aria-label="Add 5 minutes to sleep timer"
                            className="min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[11px] font-mono font-medium text-[#BAE6FD] inline-flex items-center gap-0.5 transition-colors whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            5m
                          </button>
                          <button
                            type="button"
                            data-testid="sleep-adjust-plus15"
                            onClick={() => onAdjustSleepTimer(15)}
                            aria-label="Add 15 minutes to sleep timer"
                            className="min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[11px] font-mono font-medium text-[#BAE6FD] inline-flex items-center gap-0.5 transition-colors whitespace-nowrap"
                          >
                            <Plus className="w-3 h-3" />
                            15m
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        data-testid="sleep-quick-cancel"
                        onClick={() => onSelectSleepTimer(null)}
                        className="min-h-[28px] px-2 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-medium text-rose-200 transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>

                  {sleepProgress !== null && (
                    <div
                      data-testid="sleep-quick-progress"
                      className="h-1.5 w-full rounded-full bg-[#1E293B] overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] transition-[width] duration-300"
                        style={{ width: `${Math.round(sleepProgress * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Preset Grid: Off + 15m / 30m / 45m / 60m / End of ep */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="sleep-preset-off"
                  aria-pressed={!sleepActive}
                  onClick={() => onSelectSleepTimer(null)}
                  className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    !sleepActive
                      ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                      : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                  }`}
                >
                  Off
                </button>
                {SLEEP_TIMER_PRESETS.map((preset) => {
                  const active =
                    preset.minutes === 'episode'
                      ? sleepTimer?.mode === 'end-of-episode'
                      : sleepTimer?.mode === 'timed' &&
                        sleepTimer.presetMinutes === preset.minutes;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`sleep-preset-${preset.id}`}
                      aria-pressed={active}
                      onClick={() => onSelectSleepTimer(preset.minutes)}
                      className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                          : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Custom Duration Input */}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="video-sleep-custom-minutes"
                  className="text-[11px] font-medium text-[#94A3B8] whitespace-nowrap"
                >
                  Custom
                </label>
                <div className="relative flex-1 min-w-0">
                  <input
                    id="video-sleep-custom-minutes"
                    type="number"
                    inputMode="numeric"
                    min={SLEEP_MIN_MINUTES}
                    max={SLEEP_MAX_MINUTES}
                    value={customSleepMinutes}
                    onChange={(e) => setCustomSleepMinutes(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyCustomSleep();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setSleepMenuOpen(false);
                      }
                    }}
                    aria-label="Custom sleep timer duration in minutes"
                    data-testid="sleep-custom-minutes-input"
                    className="w-full h-9 pl-2.5 pr-10 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] focus-visible:border-[#38BDF8] text-xs font-mono tabular-nums text-[#F8FAFC]"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#64748B]">
                    min
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="sleep-custom-set-btn"
                  onClick={handleApplyCustomSleep}
                  disabled={!customSleepMinutes.trim() || Number.parseInt(customSleepMinutes, 10) < SLEEP_MIN_MINUTES}
                  className="min-h-[36px] px-3 rounded-lg bg-[#38BDF8]/18 hover:bg-[#38BDF8]/28 disabled:opacity-40 border border-[#38BDF8]/35 text-xs font-medium text-[#BAE6FD] whitespace-nowrap transition-colors"
                >
                  Start
                </button>
              </div>

              {/* Completion Action Selector (Pause vs Stop & Return Home) */}
              {onUpdateSleepTimerOptions && (
                <div className="space-y-2 pt-2 border-t border-[rgba(186,230,253,0.08)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#94A3B8]">
                      When timer ends
                    </span>
                    <div
                      role="group"
                      aria-label="Action when sleep timer finishes"
                      className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.10)]"
                    >
                      <button
                        type="button"
                        data-testid="sleep-action-pause"
                        aria-pressed={sleepAction === 'pause'}
                        onClick={() => onUpdateSleepTimerOptions({ action: 'pause' })}
                        className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                          sleepAction === 'pause'
                            ? 'bg-[#38BDF8]/22 text-[#BAE6FD]'
                            : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                        }`}
                      >
                        <Pause className="w-3 h-3" />
                        Pause
                      </button>
                      <button
                        type="button"
                        data-testid="sleep-action-stop-home"
                        aria-pressed={sleepAction === 'stop-home'}
                        onClick={() => onUpdateSleepTimerOptions({ action: 'stop-home' })}
                        className={`min-h-[30px] px-2.5 rounded-md text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                          sleepAction === 'stop-home'
                            ? 'bg-[#38BDF8]/22 text-[#BAE6FD]'
                            : 'text-[#94A3B8] hover:text-[#E2E8F0]'
                        }`}
                      >
                        <Home className="w-3 h-3" />
                        Stop & Home
                      </button>
                    </div>
                  </div>

                  {/* Gentle 5-second audio fade-out switch */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#CBD5E1] inline-flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Gentle 5s audio fade-out
                    </span>
                    <button
                      type="button"
                      role="switch"
                      data-testid="sleep-fade-toggle"
                      aria-checked={sleepFadeAudio}
                      aria-label="Gentle 5-second audio fade-out before pausing"
                      onClick={() => onUpdateSleepTimerOptions({ fadeAudio: !sleepFadeAudio })}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        sleepFadeAudio ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                          sleepFadeAudio
                            ? 'translate-x-6 bg-[#030712]'
                            : 'translate-x-1 bg-[#94A3B8]'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* ==================== SHADERS TAB ==================== */}
      {tab === 'shaders' && (
        <div className="space-y-4">
          {onRefreshPicture && <RefreshPictureButton onRefresh={onRefreshPicture} onReload={onReloadPicture} />}
          {/* Performance / Weight Tier */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Anime4K quality
              </span>
              <span
                data-testid="anime4k-status"
                className="text-[11px] font-mono text-[#BAE6FD] capitalize"
              >
                {anime4kStatus}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#030712]/55 border border-[rgba(186,230,253,0.08)]">
              {(
                [
                  { id: 'mid', label: 'Mid-range (M)', sub: 'Balanced real-time' },
                  { id: 'high', label: 'High-end (VL)', sub: 'Heavier CNN weights' },
                ] as Array<{ id: Anime4KQuality; label: string; sub: string }>
              ).map((tier) => {
                const active = anime4kQuality === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    aria-pressed={active}
                    disabled={anime4kMode === 'lite'}
                    onClick={() => !active && onAnime4KChange(anime4kMode, tier.id)}
                    className={`min-h-[42px] px-3 py-1.5 rounded-lg text-left transition-colors disabled:opacity-50 ${
                      active
                        ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712]'
                        : 'text-[#CBD5E1] hover:bg-[#1E293B]'
                    }`}
                  >
                    <div className={`text-xs ${active ? 'font-semibold' : 'font-medium'}`}>
                      {tier.label}
                    </div>
                    <div className={`text-[10px] ${active ? 'text-[#030712]/80' : 'text-[#94A3B8]'}`}>
                      {tier.sub}
                    </div>
                  </button>
                );
              })}
            </div>
            {anime4kMode === 'lite' && (
              <p className="mt-1.5 text-[11px] text-[#94A3B8]">Lite skips the Anime4K neural filters. Quality applies to modes A–C and their combinations.</p>
            )}
          </div>

          {/* Off, Lite and Anime4K modes */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Upscaling
              </span>
              <span className="text-[11px] text-[#94A3B8] inline-flex items-center gap-1">
                <Cpu className="w-3 h-3 text-[#38BDF8]" />
                {webgl2Supported ? 'WebGL2 ready' : 'WebGL2 unavailable'}
              </span>
            </div>

            {ANIME4K_MODE_OPTIONS.map((opt) => {
              const active = anime4kMode === opt.id;
              const disabled = opt.id !== 'off' && !webgl2Supported;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  data-testid={`shader-mode-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    if (!active || anime4kStatus === 'fallback' || compareBypass) {
                      onAnime4KChange(opt.id, anime4kQuality);
                    }
                  }}
                  className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left border transition-colors disabled:opacity-40 ${
                    active
                      ? 'bg-[#38BDF8]/16 border-[#38BDF8]/45 text-[#F8FAFC]'
                      : 'bg-[#030712]/40 border-[rgba(186,230,253,0.08)] hover:bg-[#1E293B]/75 text-[#CBD5E1]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#F8FAFC]">{opt.label}</span>
                      {opt.costTier === 'heavy' && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#1E293B] text-[#BAE6FD]">
                          GPU Heavy
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] mt-0.5">{opt.description}</div>
                  </div>
                  {active && <Check className="w-4 h-4 text-[#38BDF8] shrink-0" />}
                </button>
              );
            })}
          </div>

          {anime4kNote && (
            <p
              data-testid="anime4k-note"
              className="text-xs text-[#CBD5E1] bg-[#1E293B]/65 border border-[rgba(186,230,253,0.14)] rounded-xl px-3 py-2 leading-relaxed"
            >
              {anime4kNote}
            </p>
          )}
        </div>
      )}

      {/* ==================== PRESETS TAB ==================== */}
      {tab === 'presets' && (
        <div className="space-y-4">
          {presetNotice && (
            <div
              role="status"
              data-testid="preset-notice"
              className="rounded-xl bg-[#38BDF8]/12 border border-[#38BDF8]/30 px-3 py-2 text-xs text-[#BAE6FD]"
            >
              {presetNotice}
            </div>
          )}

          {/* Built-in Visual Presets grid with single-frame reused thumbnail */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Visual presets
              </span>
              <span className="text-[11px] text-[#94A3B8]">Video only</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BUILT_IN_VISUAL_PRESETS.map((preset) => {
                const active = videoPref.color.preset === preset.id;
                const transferId = `hp-preview-${preset.id}`;
                const previewFilter = buildVideoColorFilterCss(preset.color, { transferId });
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`preset-card-${preset.id}`}
                    aria-pressed={active}
                    onClick={() => applyBuiltInPreset(preset.id)}
                    className={`rounded-xl overflow-hidden border text-left transition-all ${
                      active
                        ? 'border-[#38BDF8] ring-1 ring-[#38BDF8]/40 bg-[#38BDF8]/12'
                        : 'border-[rgba(186,230,253,0.10)] bg-[#030712]/50 hover:border-[#38BDF8]/40'
                    }`}
                  >
                    <div className="relative h-16 w-full bg-[#0B1120] overflow-hidden">
                      <VideoColorTransfer id={transferId} color={preset.color} />
                      {thumbnailUrl ? (
                        <img
                          src={thumbnailUrl}
                          alt=""
                          aria-hidden="true"
                          style={{ filter: previewFilter }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          style={{ filter: previewFilter }}
                          className="w-full h-full bg-gradient-to-br from-[#1E293B] via-[#0F172A] to-[#030712]"
                        />
                      )}
                      {preset.id === 'anime-4k' && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#030712]/80 text-[10px] font-medium text-[#BAE6FD]">
                          Color only
                        </span>
                      )}
                    </div>
                    <div className="px-2.5 py-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-medium text-[#F8FAFC] truncate">
                          {preset.name}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />}
                      </div>
                      <p className="text-[10px] text-[#94A3B8] truncate mt-0.5">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Custom Visual Presets (Save / Apply / Rename / Update / Delete) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                Custom presets
              </span>
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {videoPref.customPresets.length} saved
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveCustomPreset();
                  }
                }}
                placeholder="Save current look + shader…"
                aria-label="New custom preset name"
                data-testid="custom-preset-name-input"
                maxLength={32}
                className="flex-1 h-9 px-3 rounded-lg bg-[#030712]/70 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
              />
              <button
                type="button"
                data-testid="save-custom-preset-btn"
                onClick={handleSaveCustomPreset}
                className="min-h-[36px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Save
              </button>
            </div>

            {videoPref.customPresets.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-1">
                No custom presets yet. Tune sliders or Anime4K mode, then save a reusable look locally.
              </p>
            ) : (
              <div className="space-y-1.5" data-testid="custom-presets-list">
                {videoPref.customPresets.map((preset) => {
                  const active = videoPref.color.preset === preset.id;
                  const isRenaming = renamingId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      data-testid={`custom-preset-row-${preset.id}`}
                      className={`rounded-xl border px-3 py-2 transition-colors ${
                        active
                          ? 'bg-[#38BDF8]/14 border-[#38BDF8]/40'
                          : 'bg-[#030712]/45 border-[rgba(186,230,253,0.10)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {isRenaming ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleRenameCommit(preset.id);
                                }
                                if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setRenamingId(null);
                                }
                              }}
                              aria-label={`Rename preset ${preset.name}`}
                              data-testid="rename-custom-preset-input"
                              maxLength={32}
                              autoFocus
                              className="flex-1 h-8 px-2.5 rounded-md bg-[#030712] border border-[#38BDF8]/60 text-xs text-[#F8FAFC]"
                            />
                            <button
                              type="button"
                              data-testid="confirm-rename-preset-btn"
                              onClick={() => handleRenameCommit(preset.id)}
                              className="min-h-[32px] px-2.5 rounded-md bg-[#38BDF8] text-[#030712] text-xs font-semibold"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => applyCustomPreset(preset)}
                            className="flex-1 text-left min-w-0"
                          >
                            <div className="text-xs font-medium text-[#F8FAFC] truncate">
                              {preset.name}
                            </div>
                            <div className="text-[11px] font-mono text-[#94A3B8] truncate">
                              {shaderLabel(preset.shaderMode, preset.shaderQuality)}{' '}
                              · γ {preset.color.gamma.toFixed(2)}
                            </div>
                          </button>
                        )}

                        {!isRenaming && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleUpdateCustomPreset(preset)}
                              title="Update preset with current shader and color settings"
                              aria-label={`Update ${preset.name} with current settings`}
                              className="min-h-[32px] min-w-[32px] rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1] hover:text-[#BAE6FD] flex items-center justify-center"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(preset.id);
                                setRenameDraft(preset.name);
                              }}
                              title="Rename preset"
                              aria-label={`Rename ${preset.name}`}
                              className="min-h-[32px] min-w-[32px] rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1] hover:text-[#BAE6FD] flex items-center justify-center"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomPreset(preset)}
                              title="Delete preset"
                              aria-label={`Delete ${preset.name}`}
                              className="min-h-[32px] min-w-[32px] rounded-md bg-[#1E293B] hover:bg-rose-500/20 text-[#CBD5E1] hover:text-rose-200 flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== ADJUST TAB ==================== */}
      {tab === 'adjust' && (
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
              Picture adjustments (video only)
            </span>
            <button
              type="button"
              onClick={() => applyBuiltInPreset('neutral')}
              className="min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[11px] text-[#CBD5E1]"
            >
              Neutral colors
            </button>
          </div>

          <div className="space-y-3">
            <label className="grid grid-cols-[78px_1fr_48px] items-center gap-2 text-xs">
              <span className="text-[#94A3B8]">Brightness</span>
              <input
                type="range"
                min={0.25}
                max={2}
                step={0.01}
                value={videoPref.color.brightness}
                onChange={(e) => updateColorField('brightness', Number(e.target.value))}
                aria-label="Brightness"
                className="hp-slider w-full"
              />
              <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                {Math.round(videoPref.color.brightness * 100)}%
              </span>
            </label>

            <label className="grid grid-cols-[78px_1fr_48px] items-center gap-2 text-xs">
              <span className="text-[#94A3B8]">Contrast</span>
              <input
                type="range"
                min={0}
                max={2}
                step={0.01}
                value={videoPref.color.contrast}
                onChange={(e) => updateColorField('contrast', Number(e.target.value))}
                aria-label="Contrast"
                className="hp-slider w-full"
              />
              <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                {Math.round(videoPref.color.contrast * 100)}%
              </span>
            </label>

            <label className="grid grid-cols-[78px_1fr_48px] items-center gap-2 text-xs">
              <span className="text-[#BAE6FD] font-medium">Gamma</span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.01}
                value={videoPref.color.gamma}
                onChange={(e) => updateColorField('gamma', Number(e.target.value))}
                aria-label="Gamma"
                data-testid="gamma-slider"
                className="hp-slider w-full"
              />
              <span
                data-testid="gamma-value"
                className="font-mono tabular-nums text-right text-[#BAE6FD]"
              >
                {videoPref.color.gamma.toFixed(2)}
              </span>
            </label>

            <label className="grid grid-cols-[78px_1fr_48px] items-center gap-2 text-xs">
              <span className="text-[#94A3B8]">Saturation</span>
              <input
                type="range"
                min={0}
                max={3}
                step={0.01}
                value={videoPref.color.saturation}
                onChange={(e) => updateColorField('saturation', Number(e.target.value))}
                aria-label="Saturation"
                className="hp-slider w-full"
              />
              <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                {Math.round(videoPref.color.saturation * 100)}%
              </span>
            </label>

            <label className="grid grid-cols-[78px_1fr_48px] items-center gap-2 text-xs">
              <span className="text-[#94A3B8]">Warmth</span>
              <input
                type="range"
                min={-30}
                max={30}
                step={1}
                value={videoPref.color.warmth}
                onChange={(e) => updateColorField('warmth', Number(e.target.value))}
                aria-label="Warmth"
                className="hp-slider w-full"
              />
              <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                {videoPref.color.warmth > 0 ? `+${videoPref.color.warmth}` : videoPref.color.warmth}
              </span>
            </label>

            <label className="grid grid-cols-[78px_1fr_48px] items-center gap-2 text-xs">
              <span className="text-[#94A3B8]">Hue</span>
              <input
                type="range"
                min={-180}
                max={180}
                step={2}
                value={videoPref.color.hue}
                onChange={(e) => updateColorField('hue', Number(e.target.value))}
                aria-label="Hue"
                className="hp-slider w-full"
              />
              <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                {videoPref.color.hue > 0 ? `+${videoPref.color.hue}°` : `${videoPref.color.hue}°`}
              </span>
            </label>
          </div>

          <p className="text-[11px] text-[#94A3B8] leading-relaxed">
            Gamma adjusts midtones. Warmth shifts between blue and amber. Use Compare to see the original. Moving a slider returns to your edits.
          </p>
        </div>
      )}

      {/* ==================== FRAMING & TOOLS TAB ==================== */}
      {tab === 'framing' && (
        <div className="space-y-4">
          {/* Aspect Ratio & Animated Zoom */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-medium text-[#CBD5E1]">Framing & aspect ratio</h3>
              <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">
                {videoPref.fitMode === 'zoom'
                  ? `${Math.round(videoPref.zoomAmount * 100)}%`
                  : videoPref.fitMode}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#030712]/55 border border-[rgba(186,230,253,0.08)]">
              {FIT_MODES.map((m) => {
                const active = videoPref.fitMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-testid={`fit-mode-${m.id}`}
                    onClick={() => onUpdateVideoPref((prev) => ({ ...prev, fitMode: m.id }))}
                    aria-pressed={active}
                    className={`min-h-[36px] rounded-md text-xs font-medium transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                        : 'text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#1E293B]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-[#94A3B8]">Zoom amount</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums text-[#E2E8F0]">
                    {Math.round(videoPref.zoomAmount * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateVideoPref((prev) => ({
                        ...prev,
                        fitMode: 'fit',
                        zoomAmount: 1.18,
                        rotationDeg: 0,
                      }))
                    }
                    className="min-h-[28px] px-2 rounded bg-[#1E293B] hover:bg-[#283548] text-[11px] text-[#CBD5E1]"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={1.0}
                max={2.5}
                step={0.02}
                value={videoPref.zoomAmount}
                onPointerDown={() => onZoomDragChange?.(true)}
                onPointerUp={() => onZoomDragChange?.(false)}
                onPointerCancel={() => onZoomDragChange?.(false)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateVideoPref((prev) => ({
                    ...prev,
                    fitMode: 'zoom',
                    zoomAmount: val,
                  }));
                }}
                aria-label="Zoom amount"
                className="hp-slider w-full"
              />
            </div>

            {/* Rotation */}
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-xs text-[#94A3B8] inline-flex items-center gap-1.5">
                <RotateCw className="w-3.5 h-3.5" />
                Rotation
              </span>
              <div className="flex items-center gap-1">
                {ROTATIONS.map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    aria-pressed={videoPref.rotationDeg === deg}
                    onClick={() => onUpdateVideoPref((prev) => ({ ...prev, rotationDeg: deg }))}
                    className={`min-h-[30px] px-2 rounded-md text-xs font-mono ${
                      videoPref.rotationDeg === deg
                        ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                        : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            </div>
          </section>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Playback Speed (up to 5x where supported, honest 4x cap on MoviPlayer) */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <div>
                <h3 className="text-xs font-medium text-[#CBD5E1]">Playback speed</h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Pitch preserved · Engine max {maxPlaybackRate}× ({engine === 'movi' ? 'MoviPlayer' : 'Native'})
                </p>
              </div>
              <span
                data-testid="actual-playback-rate"
                className="text-xs font-mono tabular-nums text-[#BAE6FD]"
              >
                {temporaryPlaybackRate !== null
                  ? `${temporaryPlaybackRate}× boost`
                  : `${actualPlaybackRate}×`}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {ALL_PLAYBACK_RATES.map((rate) => {
                const unsupported = rate > maxPlaybackRate + 0.001;
                const active =
                  temporaryPlaybackRate === null && Math.abs(actualPlaybackRate - rate) < 0.01;
                return (
                  <button
                    key={rate}
                    type="button"
                    disabled={unsupported}
                    data-testid={`speed-btn-${rate}`}
                    onClick={() => onPlaybackRateChange(rate)}
                    aria-pressed={active}
                    title={
                      unsupported
                        ? `Max ${maxPlaybackRate}× on ${engine === 'movi' ? 'MoviPlayer audio renderer' : 'this browser'}`
                        : `Set playback speed to ${rate}×`
                    }
                    className={`min-h-[36px] rounded-lg text-xs font-mono tabular-nums transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                        : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                    }`}
                  >
                    {rate}×
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Loop & Frame Inspection Tools */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-medium text-[#CBD5E1] inline-flex items-center gap-1.5">
                  <Repeat className="w-3.5 h-3.5 text-[#38BDF8]" />
                  A–B segment loop
                </h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Repeat any scene cleanly
                  {abLoopShortcutLabel && abLoopShortcutLabel !== 'Unbound'
                    ? ` · Cycle with ${abLoopShortcutLabel}`
                    : ''}
                </p>
              </div>
              <span
                data-testid="ab-loop-status"
                className="text-xs font-mono tabular-nums text-[#BAE6FD] whitespace-nowrap"
              >
                {abPhase === 'active' && abLoop.startSec !== null && abLoop.endSec !== null
                  ? `${formatTime(abLoop.startSec)} → ${formatTime(abLoop.endSec)}`
                  : abPhase === 'pending-b' && abLoop.startSec !== null
                  ? `A ${formatTime(abLoop.startSec)} → …`
                  : 'Off'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="ab-set-a-btn"
                onClick={onSetAbLoopStart}
                className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  abLoop.startSec !== null
                    ? 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/40 hover:bg-[#38BDF8]/25'
                    : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                }`}
              >
                {abLoop.startSec !== null ? `A · ${formatTime(abLoop.startSec)}` : 'Set A'}
              </button>
              <button
                type="button"
                data-testid="ab-set-b-btn"
                onClick={onSetAbLoopEnd}
                className={`min-h-[36px] px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  abLoop.endSec !== null
                    ? 'bg-[#38BDF8]/18 text-[#BAE6FD] ring-1 ring-inset ring-[#38BDF8]/40 hover:bg-[#38BDF8]/25'
                    : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                }`}
              >
                {abLoop.endSec !== null ? `B · ${formatTime(abLoop.endSec)}` : 'Set B'}
              </button>
              <button
                type="button"
                data-testid="ab-clear-btn"
                onClick={onClearAbLoop}
                disabled={abPhase === 'off'}
                className="min-h-[36px] px-2 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#CBD5E1] transition-colors disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
              >
                Clear
              </button>
            </div>

            {/* Repeat Current Video Toggle */}
            <div className="flex items-center justify-between gap-3 pt-0.5">
              <div>
                <div className="text-xs font-medium text-[#E2E8F0]">Repeat current video</div>
                <div className="text-[11px] text-[#94A3B8]">
                  Automatically restart from 0:00 when playback finishes.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-repeat-video-switch"
                aria-checked={repeatVideo}
                aria-label="Repeat current video"
                onClick={onToggleRepeatVideo}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  repeatVideo ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    repeatVideo
                      ? 'translate-x-6 bg-[#030712]'
                      : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>

            {/* Frame Stepping & Full-Res PNG Frame Capture */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-[#CBD5E1]">Frame step & capture</span>
                <span className="text-[11px] text-[#94A3B8]">
                  {frameStepBackShortcutLabel && frameStepForwardShortcutLabel
                    ? `${frameStepBackShortcutLabel} / ${frameStepForwardShortcutLabel}`
                    : '±1 frame'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="frame-step-back-btn"
                  onClick={() => onFrameStep(-1)}
                  title={
                    frameStepBackShortcutLabel
                      ? `Step back 1 frame (${frameStepBackShortcutLabel})`
                      : 'Step back 1 frame'
                  }
                  className="min-h-[36px] px-2 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <StepBack className="w-3.5 h-3.5 text-[#38BDF8]" />
                  −1f
                </button>
                <button
                  type="button"
                  data-testid="frame-step-forward-btn"
                  onClick={() => onFrameStep(1)}
                  title={
                    frameStepForwardShortcutLabel
                      ? `Step forward 1 frame (${frameStepForwardShortcutLabel})`
                      : 'Step forward 1 frame'
                  }
                  className="min-h-[36px] px-2 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  +1f
                  <StepForward className="w-3.5 h-3.5 text-[#38BDF8]" />
                </button>
                <button
                  type="button"
                  data-testid="capture-frame-btn"
                  onClick={onCaptureFrame}
                  title={
                    captureFrameShortcutLabel
                      ? `Save current frame as PNG (${captureFrameShortcutLabel})`
                      : 'Save current frame as PNG'
                  }
                  className="min-h-[36px] px-2 rounded-lg bg-[#38BDF8]/16 hover:bg-[#38BDF8]/24 border border-[#38BDF8]/35 text-xs font-medium text-[#BAE6FD] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Save PNG
                </button>
              </div>
            </div>

            {/* Sleep Timer quick shortcut (opens authoritative header quick-settings menu) */}
            {onSelectSleepTimer && (
              <div className="pt-2 border-t border-[rgba(186,230,253,0.08)]">
                <button
                  type="button"
                  data-testid="framing-sleep-shortcut"
                  onClick={() => {
                    setSleepMenuOpen(true);
                    menuTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#030712]/50 hover:bg-[#1E293B]/75 border border-[rgba(186,230,253,0.10)] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-[#F8FAFC] inline-flex items-center gap-1.5">
                      <Moon className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Sleep timer
                    </span>
                    <span className="block text-[11px] text-[#94A3B8]">
                      Timed shutdowns, custom minutes, or end-of-episode pause
                    </span>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[#BAE6FD] whitespace-nowrap shrink-0">
                    {sleepTimerLabel || 'Off'} · Edit
                  </span>
                </button>
              </div>
            )}
          </section>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Magnifier Lens Customization */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-medium text-[#F8FAFC] inline-flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Show magnifier widget
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Tap to toggle the lens. Drag to move the widget. Right-click the video to toggle the lens even when the widget is hidden.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-magnifier-switch"
                aria-checked={videoPref.showMagnifierWidget}
                aria-label="Show magnifier widget"
                onClick={() =>
                  onUpdateVideoPref((prev) => ({
                    ...prev,
                    showMagnifierWidget: !prev.showMagnifierWidget,
                  }))
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  videoPref.showMagnifierWidget ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    videoPref.showMagnifierWidget
                      ? 'translate-x-6 bg-[#030712]'
                      : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-2.5 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3">
              <label className="grid grid-cols-[78px_1fr_44px] items-center gap-2 text-xs">
                <span className="text-[#94A3B8]">Strength</span>
                <input
                  type="range"
                  min={1.5}
                  max={4.0}
                  step={0.1}
                  value={videoPref.magnifierStrength}
                  onChange={(e) =>
                    onUpdateVideoPref((prev) => ({
                      ...prev,
                      magnifierStrength: Number(e.target.value),
                    }))
                  }
                  aria-label="Magnifier strength"
                  className="hp-slider w-full"
                />
                <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                  {videoPref.magnifierStrength.toFixed(1)}×
                </span>
              </label>

              <label className="grid grid-cols-[78px_1fr_44px] items-center gap-2 text-xs">
                <span className="text-[#94A3B8]">Diameter</span>
                <input
                  type="range"
                  min={110}
                  max={280}
                  step={6}
                  value={videoPref.magnifierDiameter}
                  onChange={(e) =>
                    onUpdateVideoPref((prev) => ({
                      ...prev,
                      magnifierDiameter: Number(e.target.value),
                    }))
                  }
                  aria-label="Magnifier lens diameter"
                  className="hp-slider w-full"
                />
                <span className="font-mono tabular-nums text-right text-[#E2E8F0]">
                  {videoPref.magnifierDiameter}px
                </span>
              </label>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs text-[#CBD5E1]">Lens border ring</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={videoPref.magnifierShowBorder}
                  aria-label="Toggle magnifier border ring"
                  onClick={() =>
                    onUpdateVideoPref((prev) => ({
                      ...prev,
                      magnifierShowBorder: !prev.magnifierShowBorder,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    videoPref.magnifierShowBorder ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      videoPref.magnifierShowBorder
                        ? 'translate-x-6 bg-[#030712]'
                        : 'translate-x-1 bg-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs text-[#CBD5E1]">Touch lens mode</div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Explicit drag-to-magnify mode on touch screens (pauses swipe gestures while active).
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={videoPref.magnifierTouchMode}
                  aria-label="Toggle touch magnifier mode"
                  onClick={() =>
                    onUpdateVideoPref((prev) => ({
                      ...prev,
                      magnifierTouchMode: !prev.magnifierTouchMode,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    videoPref.magnifierTouchMode ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      videoPref.magnifierTouchMode
                        ? 'translate-x-6 bg-[#030712]'
                        : 'translate-x-1 bg-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVideoPref((prev) => ({
                      ...prev,
                      magnifierStrength: 2.2,
                      magnifierDiameter: 168,
                      magnifierShowBorder: true,
                      magnifierTouchMode: true,
                    }))
                  }
                  className="min-h-[30px] px-2.5 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[11px] text-[#CBD5E1] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset magnifier
                </button>
              </div>
            </div>

            {/* FPS Overlay */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <div>
                <h3 className="text-sm font-medium text-[#F8FAFC]">FPS overlay</h3>
                <p className="text-xs text-[#94A3B8]">
                  Shows presented playback FPS; fades after 3 seconds.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={videoPref.fpsOverlay}
                aria-label="Toggle FPS overlay"
                onClick={() =>
                  onUpdateVideoPref((prev) => ({ ...prev, fpsOverlay: !prev.fpsOverlay }))
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                  videoPref.fpsOverlay ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    videoPref.fpsOverlay ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Sticky Reset, Original Bypass & Interactive Split Compare Footer */}
      <div className="sticky -bottom-3.5 z-10 -mx-4 -mb-3.5 px-4 py-3 bg-[#0F172A]/96 backdrop-blur-md border-t border-[rgba(186,230,253,0.10)] grid grid-cols-3 gap-2">
        <button
          type="button"
          data-testid="video-reset-btn"
          onClick={onResetVisuals}
          className="min-h-[42px] px-2.5 rounded-xl bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          Reset
        </button>
        <button
          type="button"
          data-testid="video-compare-btn"
          aria-pressed={compareBypass}
          onClick={onToggleCompare}
          className={`min-h-[42px] px-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap ${
            compareBypass
              ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] border-[#BAE6FD] font-semibold'
              : 'bg-[#030712]/70 hover:bg-[#1E293B] text-[#BAE6FD] border-[#38BDF8]/30'
          }`}
        >
          <Eye className="w-3.5 h-3.5 shrink-0" />
          {compareBypass ? 'Original' : 'Compare'}
        </button>
        <button
          type="button"
          data-testid="video-split-compare-btn"
          aria-pressed={splitCompareActive}
          onClick={() => onToggleSplitCompare?.()}
          className={`min-h-[42px] px-2.5 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap ${
            splitCompareActive
              ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] border-[#BAE6FD] font-semibold'
              : 'bg-[#030712]/70 hover:bg-[#1E293B] text-[#BAE6FD] border-[#38BDF8]/30'
          }`}
        >
          <Columns2 className="w-3.5 h-3.5 shrink-0" />
          {splitCompareActive ? 'Split On' : 'Split'}
        </button>
      </div>
    </div>
  );
};

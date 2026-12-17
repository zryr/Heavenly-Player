import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  ExternalLink,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LAYOUT_SETTLE_EASE,
  resolveTablistNavigationIndex,
} from '../lib/layoutTransitionLogic';
import {
  formatFileSize,
  formatPlaybackDiagnosticsReport,
  formatTime,
} from '../lib/format';
import { collectBookmarkTags, filterBookmarks } from '../lib/bookmarkLogic';
import {
  exportAllBookmarksToMarkdown,
  stripBookmarkMarkdown,
} from '../lib/bookmarkMarkdown';
import {
  FAVICON_PRESETS,
  resolveEffectiveTabIdentity,
  validateFaviconUrl,
  validatePanicRedirectUrl,
} from '../lib/schoolMode';
import {
  applyShortcutRebind,
  createDefaultShortcuts,
  eventToBinding,
  findShortcutConflicts,
  formatBindingLabel,
  SHORTCUT_DEFINITIONS,
  validateShortcutBinding,
  type ShortcutDefinition,
} from '../lib/shortcuts';
import {
  buildShortcutMenuEntries,
  filterShortcutMenuEntries,
} from '../lib/shortcutMenuLogic';
import type {
  AnimeProviderId,
  GestureSettings,
  PlaybackDiagnostics,
  ProviderConnectionConfig,
  SchoolModeSettings,
  ShortcutActionId,
  ShortcutMap,
  VideoBookmark,
} from '../types/player';

export type SettingsTabId = 'gestures' | 'bookmarks' | 'shortcuts' | 'school' | 'sync' | 'diagnostics';

interface SettingsModalProps {
  initialTab?: SettingsTabId;
  gestures: GestureSettings;
  showSkipCues: boolean;
  autoSkipIntroDetection: boolean;
  showBatteryOverlay: boolean;
  showShortcutOverlay: boolean;
  visualizerEnabled: boolean;
  shortcuts: ShortcutMap;
  schoolMode: SchoolModeSettings;
  providers: Record<AnimeProviderId, ProviderConnectionConfig>;
  diagnostics: PlaybackDiagnostics;
  proxyHint: string | null;
  activeFileId: string | null;
  activeFileName: string;
  currentTimeSec: number;
  allBookmarks: VideoBookmark[];
  onAddBookmark: (label: string) => void;
  onJumpToBookmark: (timeSec: number) => void;
  onDeleteBookmark: (fileId: string, bookmarkId: string) => void;
  onUpdateGestures: (updater: (prev: GestureSettings) => GestureSettings) => void;
  onToggleSkipCues: (enabled: boolean) => void;
  onToggleAutoSkipIntro: (enabled: boolean) => void;
  onToggleBatteryOverlay: (enabled: boolean) => void;
  onToggleShortcutOverlay: (enabled: boolean) => void;
  onToggleVisualizer: (enabled: boolean) => void;
  onUpdateShortcuts: (next: ShortcutMap) => void;
  onUpdateSchoolMode: (updater: (prev: SchoolModeSettings) => SchoolModeSettings) => void;
  onUpdateProvider: (
    id: AnimeProviderId,
    updater: (prev: ProviderConnectionConfig) => ProviderConnectionConfig
  ) => void;
  onTestPanic: () => void;
  onExportProfile?: () => boolean;
  onImportProfile?: (rawJson: string) => { ok: true; summary: string } | { ok: false; error: string };
  onRemappingStateChange?: (remapping: boolean) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'gestures',
  gestures,
  showSkipCues,
  autoSkipIntroDetection,
  showBatteryOverlay,
  showShortcutOverlay,
  visualizerEnabled,
  shortcuts,
  schoolMode,
  providers,
  diagnostics,
  proxyHint,
  activeFileId,
  activeFileName,
  currentTimeSec,
  allBookmarks,
  onAddBookmark,
  onJumpToBookmark,
  onDeleteBookmark,
  onUpdateGestures,
  onToggleSkipCues,
  onToggleAutoSkipIntro,
  onToggleBatteryOverlay,
  onToggleShortcutOverlay,
  onToggleVisualizer,
  onUpdateShortcuts,
  onUpdateSchoolMode,
  onUpdateProvider,
  onTestPanic,
  onExportProfile,
  onImportProfile,
  onRemappingStateChange,
}) => {
  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [shortcutFilter, setShortcutFilter] = useState('');
  const [shortcutCategory, setShortcutCategory] = useState<'All' | ShortcutDefinition['category']>('All');
  const [capturingAction, setCapturingAction] = useState<ShortcutActionId | null>(null);
  const [heldModifiers, setHeldModifiers] = useState<string[]>([]);
  const [pendingConflict, setPendingConflict] = useState<{
    targetAction: ShortcutActionId;
    candidateBinding: string;
    conflictIds: ShortcutActionId[];
    message: string;
  } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [remapperStatus, setRemapperStatus] = useState<string | null>(null);
  const [bookmarkNote, setBookmarkNote] = useState('');
  const [bookmarkQuery, setBookmarkQuery] = useState('');
  const [bookmarkTagFilter, setBookmarkTagFilter] = useState<string | null>(null);
  const [copiedBookmarks, setCopiedBookmarks] = useState(false);
  const [copiedDiagnostics, setCopiedDiagnostics] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const profileImportInputRef = useRef<HTMLInputElement | null>(null);
  const tabButtonRefs = useRef<Partial<Record<SettingsTabId, HTMLButtonElement | null>>>({});

  const bookmarkTagCounts = useMemo(() => collectBookmarkTags(allBookmarks), [allBookmarks]);
  const filteredBookmarks = useMemo(
    () => filterBookmarks(allBookmarks, bookmarkQuery, bookmarkTagFilter),
    [allBookmarks, bookmarkQuery, bookmarkTagFilter]
  );

  useEffect(() => {
    if (bookmarkTagFilter && !bookmarkTagCounts.some((t) => t.tag === bookmarkTagFilter)) {
      setBookmarkTagFilter(null);
    }
  }, [bookmarkTagFilter, bookmarkTagCounts]);

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Ensure switching away from the Shortcuts tab immediately cancels any active key capture
  useEffect(() => {
    if (tab !== 'shortcuts') {
      setCapturingAction(null);
      setHeldModifiers([]);
      setPendingConflict(null);
      setValidationError(null);
      setRemapperStatus(null);
    }
  }, [tab]);

  // Auto-dismiss transient remapper confirmation status
  useEffect(() => {
    if (!remapperStatus) return;
    const timer = window.setTimeout(() => setRemapperStatus(null), 3500);
    return () => window.clearTimeout(timer);
  }, [remapperStatus]);

  useEffect(() => {
    if (!copiedBookmarks) return;
    const timer = window.setTimeout(() => setCopiedBookmarks(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedBookmarks]);

  useEffect(() => {
    if (!copiedDiagnostics) return;
    const timer = window.setTimeout(() => setCopiedDiagnostics(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedDiagnostics]);

  useEffect(() => {
    if (!profileFeedback) return;
    const timer = window.setTimeout(() => setProfileFeedback(null), 8000);
    return () => window.clearTimeout(timer);
  }, [profileFeedback]);

  useEffect(() => {
    onRemappingStateChange?.(capturingAction !== null);
    return () => onRemappingStateChange?.(false);
  }, [capturingAction, onRemappingStateChange]);

  useEffect(() => {
    if (!capturingAction) {
      setHeldModifiers([]);
      return;
    }

    const extractMods = (e: KeyboardEvent): string[] => {
      const m: string[] = [];
      if (e.ctrlKey) m.push('Ctrl');
      if (e.altKey) m.push('Alt');
      if (e.shiftKey) m.push('Shift');
      if (e.metaKey) m.push('Meta');
      return m;
    };

    const actionLabel =
      SHORTCUT_DEFINITIONS.find((d) => d.id === capturingAction)?.label ?? capturingAction;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingAction(null);
        setHeldModifiers([]);
        setValidationError(null);
        return;
      }
      if (
        (e.key === 'Backspace' || e.key === 'Delete') &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !e.metaKey
      ) {
        onUpdateShortcuts({ ...shortcuts, [capturingAction]: '' });
        setCapturingAction(null);
        setHeldModifiers([]);
        setPendingConflict(null);
        setValidationError(null);
        setRemapperStatus(`Cleared shortcut for "${actionLabel}".`);
        return;
      }

      if (e.code === 'Tab') {
        const tabCheck = validateShortcutBinding('Tab');
        setValidationError(tabCheck.reason ?? 'Tab cannot be bound.');
        return;
      }

      setHeldModifiers(extractMods(e));
      const binding = eventToBinding(e);
      if (!binding) return;

      const validation = validateShortcutBinding(binding);
      if (!validation.valid) {
        setValidationError(validation.reason ?? 'Invalid key combination.');
        return;
      }

      setValidationError(null);

      // Re-pressing the same binding already assigned to this action finishes cleanly
      if (shortcuts[capturingAction] === binding) {
        setCapturingAction(null);
        setHeldModifiers([]);
        setPendingConflict(null);
        setRemapperStatus(`Kept "${actionLabel}" on ${formatBindingLabel(binding)}.`);
        return;
      }

      const conflicts = findShortcutConflicts(shortcuts, capturingAction, binding);
      if (conflicts.length > 0) {
        const names = conflicts
          .map((id) => SHORTCUT_DEFINITIONS.find((d) => d.id === id)?.label ?? id)
          .join(', ');
        setPendingConflict({
          targetAction: capturingAction,
          candidateBinding: binding,
          conflictIds: conflicts,
          message: `"${formatBindingLabel(binding)}" is already bound to ${names}.`,
        });
        setCapturingAction(null);
        setHeldModifiers([]);
        return;
      }

      onUpdateShortcuts({ ...shortcuts, [capturingAction]: binding });
      setCapturingAction(null);
      setHeldModifiers([]);
      setPendingConflict(null);
      setRemapperStatus(`Bound "${actionLabel}" to ${formatBindingLabel(binding)}.`);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      setHeldModifiers(extractMods(e));
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [capturingAction, shortcuts, onUpdateShortcuts]);

  const urlCheck = validatePanicRedirectUrl(schoolMode.redirectUrl);
  const tabPreview = resolveEffectiveTabIdentity(
    { ...schoolMode, enabled: true, cloakWhenInactive: false },
    false
  );

  const shortcutMenuEntries = buildShortcutMenuEntries(shortcuts, {
    schoolModeEnabled: schoolMode.enabled,
    panicShortcutEnabled: schoolMode.enablePanicShortcut,
  });
  const filteredShortcutIds = new Set(
    filterShortcutMenuEntries(shortcutMenuEntries, shortcutFilter, shortcutCategory).map(
      (entry) => entry.id
    )
  );
  const filteredShortcuts = SHORTCUT_DEFINITIONS.filter((def) =>
    filteredShortcutIds.has(def.id)
  );

  const tabs: Array<{ id: SettingsTabId; label: string }> = [
    { id: 'gestures', label: 'Gestures' },
    { id: 'bookmarks', label: 'Bookmarks' },
    { id: 'shortcuts', label: 'Shortcuts' },
    { id: 'school', label: 'School' },
    { id: 'sync', label: 'Sync' },
    { id: 'diagnostics', label: 'Info' },
  ];

  const gestureItems: Array<{
    key: keyof GestureSettings;
    title: string;
    description: string;
    disabled?: boolean;
  }> = [
    {
      key: 'leftBrightnessDrag',
      title: 'Left vertical drag — Picture brightness',
      description: 'Adjusts video picture brightness on the left side (never changes system display brightness).',
    },
    {
      key: 'rightVolumeDrag',
      title: 'Right vertical drag — App playback volume',
      description: 'Adjusts in-app playback volume on the right side when the browser allows software volume control.',
    },
    {
      key: 'horizontalSeekDrag',
      title: 'Horizontal drag — Seek preview & scrub',
      description: 'Previews target timestamp and offset while dragging; commits on release and cancels safely if interrupted.',
    },
    {
      key: 'holdToSpeed',
      title: 'Press and hold — Temporary 2× speed',
      description: 'Temporarily boosts playback speed while held and restores your previous speed immediately on release.',
    },
    {
      key: 'holdSpeedDragUp',
      title: 'Drag upward while holding — Higher speed boost',
      description: 'Extends temporary hold boost up to the active engine cap (up to 5× native, 4× MoviPlayer).',
      disabled: !gestures.holdToSpeed,
    },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-4 text-sm">
        {/* Segmented tab bar with WAI-ARIA arrow-key navigation */}
        <div
          role="tablist"
          aria-label="Settings sections"
          onKeyDown={(e) => {
            const currentIdx = tabs.findIndex((item) => item.id === tab);
            const nextIdx = resolveTablistNavigationIndex(currentIdx, tabs.length, e.key);
            if (nextIdx === null) return;
            e.preventDefault();
            const nextTab = tabs[nextIdx].id;
            setCapturingAction(null);
            setPendingConflict(null);
            setTab(nextTab);
            tabButtonRefs.current[nextTab]?.focus();
          }}
          className="grid grid-cols-3 sm:grid-cols-6 gap-1 p-1 rounded-lg bg-[#030712]/55 border border-[rgba(186,230,253,0.08)]"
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
                data-testid={`settings-tab-${t.id}`}
                onClick={() => {
                  setCapturingAction(null);
                  setPendingConflict(null);
                  setTab(t.id);
                }}
                className={`min-h-[36px] px-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                    : 'text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#1E293B]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: LAYOUT_SETTLE_EASE }}
          >
            {/* GESTURES & PLAYBACK INTERACTIONS TAB */}
            {tab === 'gestures' && (
        <div className="space-y-4" data-testid="settings-gestures-panel">
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
              Touch & surface gestures
            </h3>
            {gestureItems.map((item) => {
              const checked = gestures[item.key];
              return (
                <div
                  key={item.key}
                  className={`flex items-center justify-between gap-3 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3 ${
                    item.disabled ? 'opacity-45' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#F8FAFC]">{item.title}</div>
                    <div className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                      {item.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    disabled={item.disabled}
                    data-testid={`gesture-toggle-${item.key}`}
                    aria-checked={checked}
                    aria-label={item.title}
                    onClick={() =>
                      onUpdateGestures((prev) => ({
                        ...prev,
                        [item.key]: !prev[item.key],
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      checked ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                        checked ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <hr className="border-[rgba(186,230,253,0.10)]" />

          {/* Chapter Skip Cues & Audio Visualizer */}
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
              Playback overlays
            </h3>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F8FAFC]">
                  Skip Intro / Skip Outro button
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                  Shows a manual skip cue only when local chapter labels confidently mark Opening, Ending, Intro, Outro, OP, or ED.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-skip-cues"
                aria-checked={showSkipCues}
                aria-label="Show Skip Intro and Skip Outro buttons"
                onClick={() => onToggleSkipCues(!showSkipCues)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  showSkipCues ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    showSkipCues ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F8FAFC]">
                  Auto-detect intro transitions (+90s)
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                  Monitors opening black-frame fades and audio volume drops when no chapter intro exists to suggest a manual +90s skip.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-auto-skip-intro"
                aria-checked={autoSkipIntroDetection}
                aria-label="Toggle automated intro transition detection"
                onClick={() => onToggleAutoSkipIntro(!autoSkipIntroDetection)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  autoSkipIntroDetection ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    autoSkipIntroDetection ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F8FAFC]">
                  Battery indicator (fullscreen / full-window)
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                  Shows remaining battery charge in the top-right corner when supported by the browser Battery Status API.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-battery-overlay"
                aria-checked={showBatteryOverlay}
                aria-label="Toggle fullscreen battery overlay"
                onClick={() => onToggleBatteryOverlay(!showBatteryOverlay)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  showBatteryOverlay ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    showBatteryOverlay ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F8FAFC]">
                  Keyboard shortcut feedback overlay
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                  Briefly displays the triggered shortcut action name, live state change, and keycap combo on screen.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-shortcut-overlay"
                aria-checked={showShortcutOverlay}
                aria-label="Toggle keyboard shortcut feedback overlay"
                onClick={() => onToggleShortcutOverlay(!showShortcutOverlay)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  showShortcutOverlay ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    showShortcutOverlay ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] p-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#F8FAFC]">
                  Audio energy visualizer
                </div>
                <div className="text-[11px] text-[#94A3B8] mt-0.5 leading-relaxed">
                  Renders subtle pulsing frequency bars in the bottom-right corner when music or high-energy audio is detected.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="toggle-audio-visualizer"
                aria-checked={visualizerEnabled}
                aria-label="Toggle audio energy visualizer"
                onClick={() => onToggleVisualizer(!visualizerEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  visualizerEnabled ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    visualizerEnabled ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOOKMARKS TAB */}
      {tab === 'bookmarks' && (
        <div className="space-y-4" data-testid="settings-bookmarks-panel">
          {activeFileId ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onAddBookmark(bookmarkNote);
                setBookmarkNote('');
              }}
              className="rounded-xl bg-[#030712]/55 border border-[rgba(186,230,253,0.12)] p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#F8FAFC] truncate">
                  Bookmark {activeFileName}
                </span>
                <span className="font-mono tabular-nums text-[#BAE6FD] shrink-0">
                  {formatTime(currentTimeSec)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={bookmarkNote}
                  onChange={(e) => setBookmarkNote(e.target.value)}
                  placeholder="Optional label for this timestamp…"
                  aria-label="New bookmark label"
                  data-testid="settings-bookmark-input"
                  maxLength={64}
                  className="flex-1 h-9 px-3 rounded-lg bg-[#0F172A] border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
                />
                <button
                  type="submit"
                  data-testid="settings-add-bookmark-btn"
                  className="min-h-[36px] px-3.5 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] text-[#030712] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            </form>
          ) : (
            <p className="text-xs text-[#94A3B8] rounded-xl bg-[#030712]/45 border border-[rgba(186,230,253,0.10)] px-3 py-2.5">
              Open a video to bookmark timestamps directly, or browse previously saved moments below.
            </p>
          )}

          {allBookmarks.length === 0 ? (
            <div className="rounded-xl bg-[#030712]/35 border border-[rgba(186,230,253,0.08)] px-4 py-7 text-center space-y-1.5">
              <Bookmark className="w-5 h-5 text-[#64748B] mx-auto" />
              <p className="text-xs text-[#CBD5E1]">No saved timestamp bookmarks yet.</p>
              <p className="text-[11px] text-[#94A3B8]">
                {shortcuts.addBookmark?.trim() ? (
                  <>
                    Use the Bookmarks button in the player toolbar or press{' '}
                    <span className="font-mono text-[#BAE6FD]">
                      {formatBindingLabel(shortcuts.addBookmark)}
                    </span>{' '}
                    while watching.
                  </>
                ) : (
                  'Use the Bookmarks button in the player toolbar while watching to save scenes.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Cross-file bookmark search & Markdown export toolbar */}
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#64748B] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bookmarkQuery}
                    onChange={(e) => setBookmarkQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && bookmarkQuery.length > 0) {
                        e.preventDefault();
                        e.stopPropagation();
                        setBookmarkQuery('');
                      }
                    }}
                    placeholder="Search label, file, note, or #tag…"
                    aria-label="Search saved bookmarks"
                    data-testid="settings-bookmarks-search"
                    className="w-full h-9 pl-8 pr-8 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus-visible:border-[#38BDF8]"
                  />
                  {bookmarkQuery && (
                    <button
                      type="button"
                      onClick={() => setBookmarkQuery('')}
                      aria-label="Clear bookmark search"
                      data-testid="settings-bookmarks-search-clear"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="settings-bookmarks-export-btn"
                  disabled={filteredBookmarks.length === 0}
                  onClick={() => {
                    const md = exportAllBookmarksToMarkdown(filteredBookmarks);
                    copyTextToClipboard(md).then((ok) => {
                      if (ok) setCopiedBookmarks(true);
                    });
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] disabled:opacity-40 text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  {copiedBookmarks ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Markdown
                    </>
                  )}
                </button>
              </div>

              {/* Tag filter controls */}
              {bookmarkTagCounts.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Filter bookmarks by tag"
                  data-testid="settings-bookmarks-tag-filters"
                >
                  <button
                    type="button"
                    onClick={() => setBookmarkTagFilter(null)}
                    aria-pressed={bookmarkTagFilter === null}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                      bookmarkTagFilter === null
                        ? 'bg-[#38BDF8]/20 text-[#BAE6FD] border border-[#38BDF8]/40'
                        : 'bg-[#1E293B]/70 text-[#94A3B8] hover:text-[#E2E8F0] border border-transparent'
                    }`}
                  >
                    All ({allBookmarks.length})
                  </button>
                  {bookmarkTagCounts.map(({ tag, count }) => {
                    const active = bookmarkTagFilter === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setBookmarkTagFilter(active ? null : tag)}
                        aria-pressed={active}
                        data-testid={`settings-bookmark-tag-filter-${tag}`}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-[#38BDF8]/20 text-[#BAE6FD] border border-[#38BDF8]/40'
                            : 'bg-[#1E293B]/70 text-[#94A3B8] hover:text-[#E2E8F0] border border-transparent'
                        }`}
                      >
                        #{tag} · {count}
                      </button>
                    );
                  })}
                </div>
              )}

              {(bookmarkQuery.trim() || bookmarkTagFilter) && (
                <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                  <span className="font-mono tabular-nums" data-testid="settings-bookmarks-match-count">
                    {filteredBookmarks.length} / {allBookmarks.length} shown
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBookmarkQuery('');
                      setBookmarkTagFilter(null);
                    }}
                    className="text-[#BAE6FD] hover:underline"
                  >
                    Reset filters
                  </button>
                </div>
              )}

              {filteredBookmarks.length === 0 ? (
                <div
                  data-testid="settings-bookmarks-empty-filter"
                  className="rounded-xl bg-[#030712]/35 border border-[rgba(186,230,253,0.08)] px-4 py-6 text-center space-y-2"
                >
                  <p className="text-xs text-[#CBD5E1]">No saved bookmarks match your filter.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setBookmarkQuery('');
                      setBookmarkTagFilter(null);
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="space-y-2" data-testid="settings-bookmarks-list">
                  {filteredBookmarks.map((bm) => {
                    const isCurrentFile = activeFileId === bm.fileId;
                    return (
                      <div
                        key={bm.id}
                        data-testid={`settings-bookmark-row-${bm.id}`}
                        className="flex items-center justify-between gap-2.5 rounded-xl bg-[#030712]/50 border border-[rgba(186,230,253,0.10)] p-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="relative w-16 aspect-video rounded-md overflow-hidden bg-[#1E293B] border border-[rgba(186,230,253,0.10)] shrink-0 flex items-center justify-center">
                            {bm.thumbnailDataUrl ? (
                              <img
                                src={bm.thumbnailDataUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5 text-[#38BDF8]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[#F8FAFC] truncate">
                              {bm.label}
                            </div>
                            <div className="text-[11px] text-[#94A3B8] truncate">
                              <span className="font-mono tabular-nums text-[#BAE6FD]">
                                {formatTime(bm.timeSec)}
                              </span>
                              {' · '}
                              <span>{bm.fileName}</span>
                              {bm.tags && bm.tags.length > 0 && (
                                <>
                                  {' · '}
                                  <span className="text-[#38BDF8]">
                                    {bm.tags.map((t) => `#${t}`).join(' · ')}
                                  </span>
                                </>
                              )}
                            </div>
                            {bm.note && bm.note.trim() && (
                              <p className="text-[11px] text-[#CBD5E1]/85 truncate mt-0.5">
                                {stripBookmarkMarkdown(bm.note)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isCurrentFile && (
                            <button
                              type="button"
                              onClick={() => onJumpToBookmark(bm.timeSec)}
                              className="min-h-[36px] sm:min-h-[32px] px-2.5 rounded-lg bg-[#38BDF8]/18 hover:bg-[#38BDF8]/28 text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              Jump
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteBookmark(bm.fileId, bm.id)}
                            aria-label={`Delete bookmark ${bm.label}`}
                            className="min-h-[36px] min-w-[36px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-[#1E293B] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-200 flex items-center justify-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SHORTCUTS TAB */}
      {tab === 'shortcuts' && (
        <div className="space-y-3" data-testid="settings-shortcuts-panel">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={shortcutFilter}
                onChange={(e) => setShortcutFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && shortcutFilter.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    setShortcutFilter('');
                  }
                }}
                placeholder="Search shortcuts…"
                aria-label="Search keyboard shortcuts"
                data-testid="settings-shortcuts-search-input"
                className="w-full h-9 pl-8 pr-8 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
              />
              {shortcutFilter && (
                <button
                  type="button"
                  data-testid="settings-shortcuts-search-clear"
                  onClick={() => setShortcutFilter('')}
                  aria-label="Clear shortcut filter"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] flex items-center justify-center transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              data-testid="reset-all-shortcuts-btn"
              onClick={() => {
                onUpdateShortcuts(createDefaultShortcuts());
                setPendingConflict(null);
                setCapturingAction(null);
                setValidationError(null);
                setRemapperStatus('Reset all keyboard shortcuts to defaults.');
              }}
              className="min-h-[36px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs text-[#E2E8F0] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset defaults
            </button>
          </div>

          {/* Category filter row */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter shortcuts by category">
            {(['All', 'Playback', 'Navigation', 'Tracks & Video', 'School Mode'] as const).map(
              (cat) => {
                const active = shortcutCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setShortcutCategory(cat)}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[#38BDF8]/20 text-[#BAE6FD] border border-[#38BDF8]/40'
                        : 'bg-[#030712]/45 text-[#94A3B8] border border-[rgba(186,230,253,0.08)] hover:text-[#E2E8F0]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              }
            )}
          </div>

          {(capturingAction || validationError || pendingConflict || remapperStatus) && (
            <div className="sticky -top-3.5 z-20 space-y-2 pt-2.5 pb-1.5 -mx-2 px-2 bg-[#0F172A] border-b border-[rgba(186,230,253,0.08)]">
              {capturingAction && (
                <div
                  role="status"
                  data-testid="shortcut-capture-banner"
                  className="rounded-lg bg-[#0B192C] border border-[#38BDF8]/55 px-3 py-2 text-xs text-[#BAE6FD] flex items-center justify-between gap-2 shadow-lg"
                >
                  <span>
                    Listening for{' '}
                    <strong className="text-[#F8FAFC]">
                      {SHORTCUT_DEFINITIONS.find((d) => d.id === capturingAction)?.label}
                    </strong>
                    {heldModifiers.length > 0
                      ? ` — ${heldModifiers.join(' + ')} + …`
                      : ' — press any key combination (Esc to cancel, Delete to clear)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCapturingAction(null);
                      setValidationError(null);
                    }}
                    className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] shrink-0"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {validationError && (
                <div
                  role="alert"
                  data-testid="shortcut-validation-error"
                  className="rounded-lg bg-amber-950/75 border border-amber-400/45 px-3 py-2 text-xs text-amber-100 flex items-center justify-between gap-2 shadow-lg"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{validationError}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setValidationError(null)}
                    aria-label="Dismiss shortcut validation warning"
                    className="text-[11px] text-amber-200/80 hover:text-amber-50 shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {pendingConflict && (
                <div
                  role="alert"
                  data-testid="shortcut-conflict-banner"
                  className="rounded-lg bg-[#22111B] border border-rose-400/45 px-3 py-2.5 text-xs text-rose-100 space-y-2 shadow-lg"
                >
                  <div>{pendingConflict.message}</div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {pendingConflict.conflictIds.length === 1 && (
                      <button
                        type="button"
                        data-testid="shortcut-conflict-swap-btn"
                        onClick={() => {
                          const targetLabel =
                            SHORTCUT_DEFINITIONS.find((d) => d.id === pendingConflict.targetAction)
                              ?.label ?? pendingConflict.targetAction;
                          const otherLabel =
                            SHORTCUT_DEFINITIONS.find((d) => d.id === pendingConflict.conflictIds[0])
                              ?.label ?? pendingConflict.conflictIds[0];
                          onUpdateShortcuts(
                            applyShortcutRebind(
                              shortcuts,
                              pendingConflict.targetAction,
                              pendingConflict.candidateBinding,
                              'swap'
                            )
                          );
                          setPendingConflict(null);
                          setRemapperStatus(`Swapped shortcuts between "${targetLabel}" and "${otherLabel}".`);
                        }}
                        className="min-h-[30px] px-2.5 rounded-md bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold text-[11px]"
                      >
                        Swap bindings
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid="shortcut-conflict-replace-btn"
                      onClick={() => {
                        const targetLabel =
                          SHORTCUT_DEFINITIONS.find((d) => d.id === pendingConflict.targetAction)
                            ?.label ?? pendingConflict.targetAction;
                        onUpdateShortcuts(
                          applyShortcutRebind(
                            shortcuts,
                            pendingConflict.targetAction,
                            pendingConflict.candidateBinding,
                            'clear-conflicts'
                          )
                        );
                        setPendingConflict(null);
                        setRemapperStatus(
                          `Bound "${targetLabel}" to ${formatBindingLabel(pendingConflict.candidateBinding)}.`
                        );
                      }}
                      className="min-h-[30px] px-2.5 rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#F8FAFC] text-[11px]"
                    >
                      Replace & unbind other
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingConflict(null)}
                      className="min-h-[30px] px-2.5 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] text-[11px]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {remapperStatus && !capturingAction && !pendingConflict && !validationError && (
                <div
                  role="status"
                  data-testid="shortcut-remapper-status"
                  className="rounded-lg bg-[#0B192C]/90 border border-[#38BDF8]/30 px-3 py-1.5 text-xs text-[#BAE6FD] flex items-center justify-between gap-2"
                >
                  <span>{remapperStatus}</span>
                  <button
                    type="button"
                    onClick={() => setRemapperStatus(null)}
                    aria-label="Dismiss shortcut update notice"
                    className="text-[11px] text-[#94A3B8] hover:text-[#F8FAFC] shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          )}

          {filteredShortcuts.length === 0 ? (
            <div
              data-testid="settings-shortcuts-empty"
              className="rounded-lg bg-[#030712]/35 border border-[rgba(186,230,253,0.12)] px-4 py-8 text-center space-y-2.5"
            >
              <p className="text-xs font-medium text-[#CBD5E1]">
                No shortcuts match "{shortcutFilter.trim()}"
                {shortcutCategory !== 'All' ? ` in ${shortcutCategory}` : ''}.
              </p>
              <button
                type="button"
                data-testid="settings-shortcuts-clear-filters"
                onClick={() => {
                  setShortcutFilter('');
                  setShortcutCategory('All');
                }}
                className="min-h-[32px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[rgba(186,230,253,0.08)] border border-[rgba(186,230,253,0.12)] rounded-lg overflow-hidden">
              {filteredShortcuts.map((def) => {
                const isCapturing = capturingAction === def.id;
                const isGated = def.schoolModeOnly && !schoolMode.enabled;
                const currentBinding = shortcuts[def.id] ?? '';
                const isModified = currentBinding !== def.defaultKey;
                return (
                  <div
                    key={def.id}
                    data-testid={`shortcut-row-${def.id}`}
                    className="flex items-center justify-between gap-2.5 px-3 py-2.5 bg-[#030712]/30"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-[#F8FAFC] truncate">
                          {def.label}
                        </span>
                        {isModified && (
                          <span className="text-[10px] font-mono text-[#38BDF8]">edited</span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#94A3B8]">
                        {def.category}
                        {isGated ? ' · Requires School Mode' : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid={`shortcut-bind-btn-${def.id}`}
                        onClick={() => {
                          setPendingConflict(null);
                          setValidationError(null);
                          setRemapperStatus(null);
                          setCapturingAction(isCapturing ? null : def.id);
                        }}
                        aria-label={`Remap ${def.label} shortcut (currently ${formatBindingLabel(currentBinding)})`}
                        className={`min-h-[34px] min-w-[92px] px-2.5 rounded-md font-mono text-xs transition-colors whitespace-nowrap ${
                          isCapturing
                            ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                            : 'bg-[#1E293B] hover:bg-[#283548] text-[#BAE6FD]'
                        }`}
                      >
                        {isCapturing
                          ? heldModifiers.length > 0
                            ? `${heldModifiers.join(' + ')} + …`
                            : 'Press keys…'
                          : formatBindingLabel(currentBinding)}
                      </button>
                      {isModified && (
                        <button
                          type="button"
                          data-testid={`shortcut-reset-btn-${def.id}`}
                          onClick={() => {
                            const conflicts = findShortcutConflicts(
                              shortcuts,
                              def.id,
                              def.defaultKey
                            );
                            if (conflicts.length > 0) {
                              const names = conflicts
                                .map(
                                  (cid) =>
                                    SHORTCUT_DEFINITIONS.find((d) => d.id === cid)?.label || cid
                                )
                                .join(', ');
                              setCapturingAction(null);
                              setPendingConflict({
                                targetAction: def.id,
                                candidateBinding: def.defaultKey,
                                conflictIds: conflicts,
                                message: `Default "${formatBindingLabel(def.defaultKey)}" is currently bound to ${names}.`,
                              });
                              return;
                            }
                            onUpdateShortcuts({ ...shortcuts, [def.id]: def.defaultKey });
                            setPendingConflict(null);
                            setValidationError(null);
                            setRemapperStatus(
                              `Reset "${def.label}" to ${formatBindingLabel(def.defaultKey)}.`
                            );
                          }}
                          aria-label={`Reset ${def.label} to default (${formatBindingLabel(def.defaultKey)})`}
                          title={`Reset to ${formatBindingLabel(def.defaultKey)}`}
                          className="min-h-[34px] min-w-[30px] rounded-md bg-[#1E293B] hover:bg-[#283548] text-[#94A3B8] hover:text-[#BAE6FD] flex items-center justify-center"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {currentBinding && (
                        <button
                          type="button"
                          data-testid={`shortcut-clear-btn-${def.id}`}
                          onClick={() => {
                            onUpdateShortcuts({ ...shortcuts, [def.id]: '' });
                            setPendingConflict(null);
                            setValidationError(null);
                            setRemapperStatus(`Cleared shortcut for "${def.label}".`);
                          }}
                          aria-label={`Clear ${def.label} shortcut`}
                          title="Unbind shortcut"
                          className="min-h-[34px] min-w-[30px] rounded-md bg-[#1E293B] hover:bg-rose-500/20 text-[#94A3B8] hover:text-rose-200 flex items-center justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-[#94A3B8]">
            Supports single keys and modifier combinations (Ctrl, Shift, Alt, Meta). Shortcuts pause automatically while typing, using dialogs, or capturing keys.
          </p>
        </div>
      )}

      {/* SCHOOL MODE TAB */}
      {tab === 'school' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.12)] p-3">
            <div>
              <h3 className="text-sm font-medium text-[#F8FAFC]">School Mode</h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Off by default. Gates the panic button, panic shortcut, and custom tab cloak.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={schoolMode.enabled}
              aria-label="Enable School Mode"
              onClick={() =>
                onUpdateSchoolMode((prev) => ({ ...prev, enabled: !prev.enabled }))
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                schoolMode.enabled ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                  schoolMode.enabled ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                }`}
              />
            </button>
          </div>

          <div className={`space-y-4 ${schoolMode.enabled ? '' : 'opacity-45 pointer-events-none'}`}>
            {/* Separate Panic Controls */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#F8FAFC]">Touch panic button</div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Shows an accessible panic trigger on the player toolbar.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={!schoolMode.enabled}
                  aria-checked={schoolMode.showTouchPanicButton}
                  aria-label="Show touch panic button"
                  onClick={() =>
                    onUpdateSchoolMode((p) => ({
                      ...p,
                      showTouchPanicButton: !p.showTouchPanicButton,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    schoolMode.showTouchPanicButton ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      schoolMode.showTouchPanicButton ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-[#F8FAFC]">
                    Panic keyboard shortcut ({formatBindingLabel(shortcuts.panic)})
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Mutes, pauses, saves resume, and navigates immediately.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={!schoolMode.enabled}
                  aria-checked={schoolMode.enablePanicShortcut}
                  aria-label="Enable panic keyboard shortcut"
                  onClick={() =>
                    onUpdateSchoolMode((p) => ({
                      ...p,
                      enablePanicShortcut: !p.enablePanicShortcut,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    schoolMode.enablePanicShortcut ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      schoolMode.enablePanicShortcut ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Destination URL */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#CBD5E1]" htmlFor="hp-panic-url">
                Panic destination URL (http:// or https://)
              </label>
              <input
                id="hp-panic-url"
                type="url"
                disabled={!schoolMode.enabled}
                value={schoolMode.redirectUrl}
                onChange={(e) =>
                  onUpdateSchoolMode((p) => ({ ...p, redirectUrl: e.target.value }))
                }
                placeholder="https://docs.google.com"
                className="w-full h-10 px-3 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC] placeholder:text-[#64748B]"
              />
              {!urlCheck.valid && (
                <p role="alert" className="text-xs text-rose-300">
                  {urlCheck.error}
                </p>
              )}
              <button
                type="button"
                disabled={!schoolMode.enabled || !urlCheck.valid}
                onClick={onTestPanic}
                className="min-h-[34px] px-3 rounded-lg bg-rose-500/18 hover:bg-rose-500/28 disabled:opacity-40 text-xs font-medium text-rose-200 inline-flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Trigger panic redirect now
              </button>
            </div>

            <hr className="border-[rgba(186,230,253,0.10)]" />

            {/* Tab Cloak Appearance & Preview */}
            <div className="space-y-2.5">
              <div className="text-xs font-medium text-[#CBD5E1]">Tab appearance</div>

              {/* Live browser tab preview */}
              <div
                data-testid="tab-cloak-preview"
                className="rounded-lg bg-[#030712] border border-[rgba(186,230,253,0.12)] p-2.5"
              >
                <div className="text-[10px] text-[#94A3B8] mb-1.5">Browser tab preview</div>
                <div className="inline-flex items-center gap-2 max-w-full rounded-md bg-[#1E293B] border border-[rgba(186,230,253,0.14)] px-3 py-1.5">
                  <img
                    src={tabPreview.faviconHref}
                    alt="Tab icon preview"
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-xs shrink-0 object-contain"
                  />
                  <span className="text-xs text-[#F8FAFC] truncate">{tabPreview.title}</span>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-xs text-[#94A3B8]">Custom tab title</span>
                <input
                  type="text"
                  disabled={!schoolMode.enabled}
                  value={schoolMode.customTabTitle}
                  onChange={(e) =>
                    onUpdateSchoolMode((p) => ({ ...p, customTabTitle: e.target.value }))
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC]"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-[#94A3B8]">Tab icon preset</span>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    Object.keys(FAVICON_PRESETS) as Array<
                      Exclude<SchoolModeSettings['customFaviconPreset'], 'custom'>
                    >
                  ).map((presetKey) => {
                    const active = schoolMode.customFaviconPreset === presetKey;
                    return (
                      <button
                        key={presetKey}
                        type="button"
                        disabled={!schoolMode.enabled}
                        onClick={() =>
                          onUpdateSchoolMode((p) => ({
                            ...p,
                            customFaviconPreset: presetKey,
                            customTabTitle: FAVICON_PRESETS[presetKey].titleSuggestion,
                          }))
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                            : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                        }`}
                      >
                        <img
                          src={FAVICON_PRESETS[presetKey].href}
                          alt=""
                          aria-hidden="true"
                          className="w-3.5 h-3.5"
                        />
                        {FAVICON_PRESETS[presetKey].label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={!schoolMode.enabled}
                    onClick={() =>
                      onUpdateSchoolMode((p) => ({ ...p, customFaviconPreset: 'custom' }))
                    }
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                      schoolMode.customFaviconPreset === 'custom'
                        ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] font-semibold'
                        : 'bg-[#1E293B] hover:bg-[#283548] text-[#CBD5E1]'
                    }`}
                  >
                    Custom URL
                  </button>
                </div>

                {schoolMode.customFaviconPreset === 'custom' && (
                  <div className="space-y-1">
                    <input
                      type="url"
                      disabled={!schoolMode.enabled}
                      value={schoolMode.customFaviconUrl}
                      onChange={(e) =>
                        onUpdateSchoolMode((p) => ({ ...p, customFaviconUrl: e.target.value }))
                      }
                      placeholder="https://example.com/favicon.png"
                      aria-label="Custom favicon URL"
                      className="w-full h-9 px-3 rounded-lg bg-[#030712]/60 border border-[rgba(186,230,253,0.14)] text-xs text-[#F8FAFC]"
                    />
                    {schoolMode.customFaviconUrl &&
                      !validateFaviconUrl(schoolMode.customFaviconUrl) && (
                        <p className="text-xs text-rose-300">
                          Use a valid https://, http://, or base64 PNG/ICO image URL.
                        </p>
                      )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <div>
                  <div className="text-xs font-medium text-[#F8FAFC]">
                    Cloak only when tab is inactive
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Restores Heavenly Player title and icon when you return to this tab.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled={!schoolMode.enabled}
                  aria-checked={schoolMode.cloakWhenInactive}
                  aria-label="Cloak only when tab is inactive"
                  onClick={() =>
                    onUpdateSchoolMode((p) => ({
                      ...p,
                      cloakWhenInactive: !p.cloakWhenInactive,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    schoolMode.cloakWhenInactive ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      schoolMode.cloakWhenInactive ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ANIME SYNC QUICK SETTINGS TAB */}
      {tab === 'sync' && (
        <div className="space-y-3">
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Both anime trackers start off so ordinary movies and TV play privately with zero lookups. Enable a provider below. During playback, open Track (or More → Anime Tracking) and choose Configure accounts to see the redirect URL and sign-in steps.
          </p>
          {(['anilist', 'mal'] as AnimeProviderId[]).map((pid) => {
            const cfg = providers[pid];
            const name = pid === 'anilist' ? 'AniList' : 'MyAnimeList';
            return (
              <div
                key={pid}
                className="flex items-center justify-between gap-3 rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.12)] p-3"
              >
                <div>
                  <div className="text-sm font-medium text-[#F8FAFC]">{name}</div>
                  <div className="text-xs text-[#94A3B8]">
                    {cfg.enabled
                      ? cfg.connected
                        ? `Connected${cfg.username ? ` · ${cfg.username}` : ''}`
                        : 'Enabled (configure OAuth in Anime menu during playback)'
                      : 'Disabled'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={cfg.enabled}
                  aria-label={`Enable ${name} tracking`}
                  onClick={() =>
                    onUpdateProvider(pid, (p) => ({ ...p, enabled: !p.enabled }))
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                    cfg.enabled ? 'bg-[#38BDF8]' : 'bg-[#1E293B]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                      cfg.enabled ? 'translate-x-6 bg-[#030712]' : 'translate-x-1 bg-[#94A3B8]'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* DIAGNOSTICS TAB */}
      {tab === 'diagnostics' && (
        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#CBD5E1]">Playback diagnostics</span>
            <button
              type="button"
              data-testid="settings-diagnostics-copy-btn"
              onClick={() => {
                const report = formatPlaybackDiagnosticsReport(diagnostics);
                copyTextToClipboard(report).then((ok) => {
                  if (ok) setCopiedDiagnostics(true);
                });
              }}
              className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              {copiedDiagnostics ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy report
                </>
              )}
            </button>
          </div>
          <div className="rounded-lg bg-[#030712]/45 border border-[rgba(186,230,253,0.12)] divide-y divide-[rgba(186,230,253,0.08)]">
            {[
              ['File', diagnostics.fileName || 'No file open'],
              ['Size', diagnostics.fileSizeBytes ? formatFileSize(diagnostics.fileSizeBytes) : '—'],
              ['Container / Engine', `${diagnostics.container} · ${diagnostics.engine === 'movi' ? 'MoviPlayer 0.4.1' : 'Native HTMLVideo'}`],
              ['Video Codec', diagnostics.videoCodec],
              ['Video Decoder', diagnostics.videoDecoder],
              ['Resolution', diagnostics.resolution],
              [
                'Frame Rate',
                `Measured ${diagnostics.measuredFps ?? '—'} fps · Source ${diagnostics.sourceFps ?? '—'} fps · Display ${diagnostics.displayHz ?? '—'} Hz`,
              ],
              [
                'Frames',
                `Presented ${diagnostics.framesPresented} · Dropped ${diagnostics.framesDropped}`,
              ],
              [
                'Audio',
                `${diagnostics.audioCodec} · ${diagnostics.audioChannels || 0}ch · ${diagnostics.audioSampleRate ? `${Math.round(diagnostics.audioSampleRate / 1000)} kHz` : '—'} · EQ ${diagnostics.audioGraphStatus}`,
              ],
              ['Subtitle Engine', diagnostics.subtitleRenderMode],
              [
                'Embedded Fonts',
                diagnostics.embeddedFonts.length > 0
                  ? diagnostics.embeddedFonts.join(', ')
                  : 'None detected',
              ],
              [
                'Anime4K WebGL2',
                `${diagnostics.anime4kStatus}${diagnostics.anime4kNote ? ` — ${diagnostics.anime4kNote}` : ''}`,
              ],
              [
                'Playback Rate',
                `${diagnostics.actualPlaybackRate ?? 1}× (engine max ${diagnostics.maxPlaybackRate ?? 4}×)`,
              ],
              [
                'Chapters',
                diagnostics.chapterCount && diagnostics.chapterCount > 0
                  ? `${diagnostics.chapterCount} detected`
                  : 'None detected',
              ],
            ].map(([label, val]) => (
              <div
                key={label}
                className="grid grid-cols-[126px_1fr] gap-2 px-3 py-2 items-baseline"
              >
                <span className="text-[#94A3B8]">{label}</span>
                <span className="font-mono tabular-nums text-[#F8FAFC] break-words">
                  {val}
                </span>
              </div>
            ))}
          </div>

          {diagnostics.lastError && (
            <div className="rounded-lg bg-rose-500/12 border border-rose-400/25 p-2.5 text-rose-200">
              Last error: {diagnostics.lastError}
            </div>
          )}

          {(onExportProfile || onImportProfile) && (
            <div
              data-testid="settings-profile-backup-section"
              className="rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.12)] p-3 space-y-2.5 text-[#CBD5E1]"
            >
              <div className="space-y-0.5">
                <div className="font-medium text-[#F8FAFC]">Backup &amp; restore player profile</div>
                <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                  Save or transfer custom presets, shortcuts, gestures, subtitle styles, audio EQ, and bookmarks as JSON. OAuth tokens are excluded.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onExportProfile && (
                  <button
                    type="button"
                    data-testid="settings-profile-export-btn"
                    onClick={() => {
                      const ok = onExportProfile();
                      if (ok) {
                        setProfileFeedback({
                          kind: 'success',
                          message: 'Exported player profile backup JSON.',
                        });
                      }
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#0F172A] hover:bg-[#38BDF8]/18 border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#BAE6FD] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export JSON
                  </button>
                )}
                {onImportProfile && (
                  <>
                    <input
                      ref={profileImportInputRef}
                      type="file"
                      accept=".json,application/json"
                      data-testid="settings-profile-import-input"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        file
                          .text()
                          .then((text) => {
                            const res = onImportProfile(text);
                            if (res.ok) {
                              setProfileFeedback({ kind: 'success', message: res.summary });
                            } else {
                              setProfileFeedback({ kind: 'error', message: res.error });
                            }
                          })
                          .catch(() => {
                            setProfileFeedback({
                              kind: 'error',
                              message: 'Failed to read the selected backup file.',
                            });
                          });
                      }}
                    />
                    <button
                      type="button"
                      data-testid="settings-profile-import-btn"
                      onClick={() => profileImportInputRef.current?.click()}
                      className="min-h-[34px] px-3 rounded-lg bg-[#0F172A] hover:bg-[#38BDF8]/18 border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#E2E8F0] hover:text-[#BAE6FD] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import JSON
                    </button>
                  </>
                )}
              </div>
              {profileFeedback && (
                <p
                  role="status"
                  data-testid="settings-profile-feedback"
                  className={`text-[11px] leading-snug rounded-md px-2.5 py-1.5 border ${
                    profileFeedback.kind === 'success'
                      ? 'bg-emerald-500/12 border-emerald-400/25 text-emerald-200'
                      : 'bg-rose-500/12 border-rose-400/25 text-rose-200'
                  }`}
                >
                  {profileFeedback.message}
                </p>
              )}
            </div>
          )}

          <div className="rounded-lg bg-[#1E293B]/60 border border-[rgba(186,230,253,0.12)] p-3 space-y-1.5 text-[#CBD5E1]">
            <div className="font-medium text-[#F8FAFC]">Static hosting & proxy compatibility</div>
            <p>
              {proxyHint ||
                'Running as a static client-side app with relative worker, WASM, and font paths. If workers or WASM are blocked under a proxy wrapper, open the direct hosted origin.'}
            </p>
            <a
              href={window.location.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#BAE6FD] hover:underline"
            >
              <ExternalLink className="w-3 h-3" /> Current origin: {window.location.origin}
            </a>
          </div>
        </div>
      )}
          </motion.div>
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};

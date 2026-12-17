import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  Film,
  ListOrdered,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { SeekThumbnailSampler } from '../engine/seekThumbnailSampler';
import {
  filterChapters,
  findActiveChapter,
  getChapterProgressRatio,
  splitChapterMatchSegments,
} from '../lib/chapterLogic';
import { formatTime } from '../lib/format';
import { getMenuSurfaceMotionSpec } from '../lib/layoutTransitionLogic';
import type { AutoSkipSuggestion, NormalizedChapter } from '../types/player';

interface ChaptersDropdownProps {
  open: boolean;
  chapters: NormalizedChapter[];
  currentTime: number;
  duration: number;
  autoSkipSuggestion?: AutoSkipSuggestion | null;
  sampler?: SeekThumbnailSampler | null;
  onJumpToChapter: (chapter: NormalizedChapter) => void;
  onSkipCueJump?: (targetSec: number, label: string) => void;
  onClose: () => void;
}

/**
 * Anchored Heavenly Node dropdown popover rendered directly above the TransportBar.
 * Displays all embedded video chapters with instant search filtering, lazily sampled
 * preview frames, live active-chapter tracking, Skip Intro / Skip Outro integration,
 * and quick-jump controls.
 */
export const ChaptersDropdown: React.FC<ChaptersDropdownProps> = ({
  open,
  chapters,
  currentTime,
  duration,
  autoSkipSuggestion,
  sampler,
  onJumpToChapter,
  onSkipCueJump,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [chapterThumbs, setChapterThumbs] = useState<Record<string, string>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const searchQueryRef = useRef('');

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    searchQueryRef.current = searchQuery;
  }, [searchQuery]);

  const activeChapter = findActiveChapter(chapters, currentTime);
  const activeIndex = activeChapter ? activeChapter.index : -1;

  const filteredChapters = useMemo(
    () => filterChapters(chapters, searchQuery),
    [chapters, searchQuery]
  );
  const isFiltering = searchQuery.trim().length > 0;

  // Reset cached chapter thumbnails and search query when the chapter list changes (new file loaded)
  const chapterKeySignature = chapters.map((c) => c.id).join('|');
  useEffect(() => {
    setChapterThumbs({});
    setSearchQuery('');
  }, [chapterKeySignature]);

  // Clear search query cleanly whenever the dropdown closes
  useEffect(() => {
    if (!open && searchQuery) {
      setSearchQuery('');
    }
  }, [open, searchQuery]);

  // Lazily populate chapter thumbnails sequentially when the dropdown opens
  useEffect(() => {
    if (!open || !sampler || chapters.length === 0 || duration <= 0) return;
    let cancelled = false;

    const loadAll = async () => {
      for (const ch of chapters) {
        if (cancelled) return;
        // Sample slightly after the chapter start (avoiding black fade-in transitions at exact 0.00s)
        const sampleOffset = Math.min(1.4, Math.max(0.25, ch.duration * 0.18));
        const sampleSec = Math.min(Math.max(0, duration - 0.15), ch.start + sampleOffset);
        const dataUrl = await sampler.sampleChapterThumbnail(sampleSec, duration);
        if (cancelled) return;
        if (dataUrl) {
          setChapterThumbs((prev) => (prev[ch.id] ? prev : { ...prev, [ch.id]: dataUrl }));
        }
      }
    };

    loadAll().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, sampler, chapters, duration]);

  // Close on outside click or Escape key, manage focus cleanly, and avoid re-binding on every timeupdate
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      if (chapters.length > 0 && searchInputRef.current) {
        searchInputRef.current.focus({ preventScroll: true });
      } else {
        containerRef.current?.focus({ preventScroll: true });
      }
    }, 20);

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      // Let either chapter toggle trigger in TransportBar handle its own click without double-toggling
      if (
        target.closest('[data-testid="chapters-menu-btn"]') ||
        target.closest('[data-testid="active-chapter-pill"]')
      ) {
        return;
      }
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (searchQueryRef.current.trim().length > 0) {
          setSearchQuery('');
          searchInputRef.current?.focus({ preventScroll: true });
          return;
        }
        onCloseRef.current();
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [open, chapters.length]);

  const canPrev = activeIndex > 0;
  const canNext = activeIndex >= 0 && activeIndex < chapters.length - 1;
  const prefersReducedMotion = Boolean(useReducedMotion());
  const popoverMotion = getMenuSurfaceMotionSpec(false, prefersReducedMotion);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            ref={containerRef}
            tabIndex={-1}
            role="dialog"
            aria-label="Video chapters"
            data-testid="chapters-dropdown"
            data-surface-motion={prefersReducedMotion ? 'reduced' : 'spring'}
            data-no-gesture="true"
            initial={popoverMotion.initial}
            animate={{
              ...popoverMotion.animate,
              transition: popoverMotion.enterTransition,
            }}
            exit={{
              ...popoverMotion.exit,
              transition: popoverMotion.exitTransition,
            }}
            className="pointer-events-auto absolute bottom-full right-3 sm:right-5 mb-2.5 z-40 w-[min(390px,calc(100vw-24px))] rounded-2xl bg-[#0F172A]/96 backdrop-blur-xl border border-[rgba(186,230,253,0.18)] shadow-[0_20px_50px_rgba(3,7,18,0.8)] overflow-hidden focus-visible:!outline-none origin-bottom-right"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[rgba(186,230,253,0.12)] bg-[#030712]/45">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/30 text-[#38BDF8] flex items-center justify-center shrink-0">
                  <ListOrdered className="w-3.5 h-3.5" />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-semibold text-[#F8FAFC] tracking-tight">Chapters</h3>
                    <span
                      data-testid="chapters-match-count"
                      className="text-[11px] font-mono tabular-nums text-[#94A3B8]"
                    >
                      {isFiltering
                        ? `${filteredChapters.length} / ${chapters.length}`
                        : chapters.length > 0
                        ? `${chapters.length}`
                        : '0'}
                    </span>
                  </div>
                  {activeChapter && (
                    <p className="text-[11px] text-[#BAE6FD] truncate">
                      Now: {activeChapter.title}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {chapters.length > 1 && (
                  <>
                    <button
                      type="button"
                      data-testid="chapter-prev-btn"
                      disabled={!canPrev}
                      onClick={() => {
                        if (canPrev) onJumpToChapter(chapters[activeIndex - 1]);
                      }}
                      aria-label="Previous chapter"
                      title="Previous chapter"
                      className="min-h-[30px] min-w-[30px] max-md:min-h-[38px] max-md:min-w-[38px] rounded-lg bg-[#1E293B]/80 hover:bg-[#38BDF8]/18 text-[#CBD5E1] hover:text-[#BAE6FD] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      data-testid="chapter-next-btn"
                      disabled={!canNext}
                      onClick={() => {
                        if (canNext) onJumpToChapter(chapters[activeIndex + 1]);
                      }}
                      aria-label="Next chapter"
                      title="Next chapter"
                      className="min-h-[30px] min-w-[30px] max-md:min-h-[38px] max-md:min-w-[38px] rounded-lg bg-[#1E293B]/80 hover:bg-[#38BDF8]/18 text-[#CBD5E1] hover:text-[#BAE6FD] disabled:opacity-35 disabled:pointer-events-none flex items-center justify-center transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close chapters menu"
                  className="min-h-[30px] min-w-[30px] max-md:min-h-[38px] max-md:min-w-[38px] rounded-lg hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search Filter Bar (pinned at top whenever file has chapters) */}
            {chapters.length > 0 && (
              <div className="px-2.5 py-2 border-b border-[rgba(186,230,253,0.10)] bg-[#030712]/30">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 w-3.5 h-3.5 text-[#64748B]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && filteredChapters.length > 0) {
                        e.preventDefault();
                        onJumpToChapter(filteredChapters[0]);
                        onClose();
                      } else if (e.key === 'ArrowDown' && filteredChapters.length > 0) {
                        e.preventDefault();
                        const firstBtn = containerRef.current?.querySelector<HTMLButtonElement>(
                          '[data-testid^="chapter-item-"]'
                        );
                        firstBtn?.focus();
                      }
                    }}
                    placeholder="Filter chapters by title or keyword…"
                    aria-label="Filter chapters by title or keyword"
                    data-testid="chapters-search-input"
                    className="w-full h-9 max-md:h-10 pl-8 pr-8 rounded-lg bg-[#0F172A]/95 border border-[rgba(186,230,253,0.14)] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/35 focus:border-[#38BDF8]/75 text-xs text-[#F8FAFC] placeholder:text-[#64748B] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus({ preventScroll: true });
                      }}
                      aria-label="Clear chapter search"
                      data-testid="chapters-search-clear-btn"
                      className="absolute right-1 min-h-[28px] min-w-[28px] rounded-md text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Body */}
            <div className="max-h-[300px] overflow-y-auto p-2 space-y-1.5" role="menu">
              {chapters.length === 0 ? (
                <div
                  data-testid="chapters-empty-state"
                  className="px-3 py-5 text-center space-y-2.5"
                >
                  <div className="w-9 h-9 rounded-xl bg-[#030712]/70 border border-[rgba(186,230,253,0.12)] text-[#64748B] flex items-center justify-center mx-auto">
                    <Film className="w-4 h-4" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#E2E8F0]">
                      No embedded chapters in this file
                    </p>
                    <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                      Chapters appear automatically for MKV and MP4 files containing chapter metadata.
                    </p>
                  </div>

                  {autoSkipSuggestion && onSkipCueJump && (
                    <button
                      type="button"
                      data-testid="chapters-auto-skip-btn"
                      onClick={() => {
                        onSkipCueJump(
                          autoSkipSuggestion.targetSec,
                          `Skip Intro (+${autoSkipSuggestion.skipDeltaSec}s)`
                        );
                        onClose();
                      }}
                      className="w-full mt-2 px-3 py-2 rounded-xl bg-[#38BDF8]/14 hover:bg-[#38BDF8]/22 border border-[#38BDF8]/35 text-left flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#BAE6FD] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                          Auto-detected intro end
                        </div>
                        <div className="text-[11px] text-[#94A3B8] truncate">
                          {autoSkipSuggestion.reasonLabel}
                        </div>
                      </div>
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-[#38BDF8] shrink-0">
                        {formatTime(autoSkipSuggestion.targetSec)}
                      </span>
                    </button>
                  )}
                </div>
              ) : filteredChapters.length === 0 ? (
                <div
                  data-testid="chapters-search-empty"
                  className="px-3 py-6 text-center space-y-2.5"
                >
                  <p className="text-xs font-medium text-[#E2E8F0]">
                    No chapters match &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <p className="text-[11px] text-[#94A3B8]">
                    Try another title word, chapter number, or keyword like intro or outro.
                  </p>
                  <button
                    type="button"
                    data-testid="chapters-search-reset-btn"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus({ preventScroll: true });
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#1E293B] hover:bg-[#283548] text-xs font-medium text-[#BAE6FD] transition-colors"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                filteredChapters.map((chapter) => {
                  const isActive = activeChapter?.id === chapter.id;
                  const progressRatio = isActive
                    ? getChapterProgressRatio(chapter, currentTime)
                    : 0;
                  const thumbUrl = chapterThumbs[chapter.id];
                  const indexBadge = String(chapter.index + 1).padStart(2, '0');
                  const skipCueTag =
                    chapter.skipKind === 'intro'
                      ? 'Intro'
                      : chapter.skipKind === 'outro'
                      ? 'Outro'
                      : null;
                  const titleSegments = isFiltering
                    ? splitChapterMatchSegments(chapter.title, searchQuery)
                    : null;

                  return (
                    <div
                      key={chapter.id}
                      data-testid={`chapter-row-${chapter.index}`}
                      data-active={isActive ? 'true' : 'false'}
                      className={`relative rounded-xl border overflow-hidden transition-colors ${
                        isActive
                          ? 'bg-[#38BDF8]/12 border-[#38BDF8]/45'
                          : 'bg-[#030712]/50 border-[rgba(186,230,253,0.10)] hover:border-[#38BDF8]/30 hover:bg-[#030712]/75'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 p-2">
                        <button
                          type="button"
                          role="menuitem"
                          data-testid={`chapter-item-${chapter.index}`}
                          onClick={() => {
                            onJumpToChapter(chapter);
                            onClose();
                          }}
                          aria-label={`Jump to chapter ${chapter.index + 1}: ${chapter.title} at ${formatTime(chapter.start)}`}
                          className="flex items-center gap-2.5 flex-1 min-w-0 text-left rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]/85 focus-visible:ring-offset-1 focus-visible:ring-offset-[#030712]"
                        >
                          {/* Sampled chapter thumbnail or index tile */}
                          <div className="relative w-20 aspect-video rounded-lg overflow-hidden bg-[#1E293B] border border-[rgba(186,230,253,0.12)] shrink-0 flex items-center justify-center">
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt=""
                                data-testid={`chapter-thumb-${chapter.index}`}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="font-mono text-xs font-semibold text-[#64748B]">
                                {indexBadge}
                              </span>
                            )}
                            <span className="absolute bottom-0.5 right-0.5 px-1 rounded bg-[#030712]/85 font-mono text-[10px] tabular-nums text-[#BAE6FD]">
                              {formatTime(chapter.start)}
                            </span>
                            {isActive && (
                              <span
                                aria-hidden="true"
                                className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-[#38BDF8] text-[#030712] flex items-center justify-center shadow"
                              >
                                <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                              </span>
                            )}
                          </div>

                          {/* Chapter title, metadata, duration */}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-mono text-[10px] tabular-nums text-[#64748B] shrink-0">
                                {indexBadge}
                              </span>
                              <span
                                className={`text-xs font-medium truncate ${
                                  isActive ? 'text-[#BAE6FD]' : 'text-[#F8FAFC]'
                                }`}
                              >
                                {titleSegments
                                  ? titleSegments.map((seg, i) =>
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
                                  : chapter.title}
                              </span>
                            </div>

                            <div className="mt-1 flex items-center flex-wrap gap-1.5 text-[11px] text-[#94A3B8]">
                              <span className="font-mono tabular-nums">
                                {formatTime(chapter.start)}
                                {chapter.duration > 0 ? ` · ${formatTime(chapter.duration)}` : ''}
                              </span>
                              {skipCueTag && (
                                <span
                                  data-testid={`chapter-skip-badge-${chapter.index}`}
                                  className="text-[11px] font-medium text-[#38BDF8]"
                                >
                                  · {skipCueTag}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        {/* Direct "Skip past" action for Intro / Outro chapters linked to Skip Cues */}
                        {chapter.skipCue && onSkipCueJump && (
                          <button
                            type="button"
                            data-testid={`chapter-skip-past-${chapter.index}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSkipCueJump(chapter.skipCue!.end, chapter.skipCue!.label);
                              onClose();
                            }}
                            title={`${chapter.skipCue.label} (jump to ${formatTime(chapter.skipCue.end)})`}
                            aria-label={`${chapter.skipCue.label}, jump to ${formatTime(chapter.skipCue.end)}`}
                            className="min-h-[30px] max-md:min-h-[38px] px-2.5 rounded-lg bg-[#38BDF8]/16 hover:bg-[#38BDF8]/28 border border-[#38BDF8]/35 text-[11px] font-semibold text-[#BAE6FD] inline-flex items-center gap-1 shrink-0 transition-colors"
                          >
                            <FastForward className="w-3 h-3 text-[#38BDF8]" />
                            <span>Skip</span>
                          </button>
                        )}
                      </div>

                      {/* Live progress hairline on the active chapter */}
                      {isActive && (
                        <div
                          aria-hidden="true"
                          className="h-[2px] w-full bg-[#38BDF8]/15"
                        >
                          <div
                            style={{ width: `${Math.round(progressRatio * 100)}%` }}
                            className="h-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] transition-[width] duration-200"
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};


import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { LAYOUT_SETTLE_EASE, getMenuSurfaceMotionSpec } from '../lib/layoutTransitionLogic';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  FolderOpen,
  Globe,
  Link2,
  Magnet,
  Play,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatTime } from '../lib/format';
import {
  findInitialCarouselIndex,
  formatRelativeWatchedTime,
  resolveCarouselIndexAfterRemoval,
  stepCarouselIndex,
  type RecentlyWatchedItem,
} from '../lib/recentlyWatchedLogic';
import type { ResumeRecord } from '../types/player';

interface ContinueWatchingModalProps {
  open: boolean;
  items: RecentlyWatchedItem[];
  initialFileId?: string | null;
  readyFileIds?: ReadonlySet<string>;
  onClose: () => void;
  onJumpInstant: (item: RecentlyWatchedItem) => void;
  recoveryId?: string;
  onReimport: (files: File[], record: ResumeRecord, folder: boolean, signal: AbortSignal) => Promise<void>;
  onResumeUrl: (url: string, record: ResumeRecord) => void;
  onSubmitCustomLink: (rawLink: string, record: ResumeRecord) => string | null;
  onRemove: (fileId: string) => void;
}

/**
 * Continue Watching Carousel Modal:
 * Displays up to the 5 most recently watched videos with their exact captured frame
 * screenshots and saved timestamps clearly visible, letting viewers cycle through
 * recent sessions and jump straight back in with a single click.
 */
export const ContinueWatchingModal: React.FC<ContinueWatchingModalProps> = ({
  open,
  items,
  initialFileId = null,
  readyFileIds,
  onClose,
  onJumpInstant,
  recoveryId,
  onReimport,
  onResumeUrl,
  onSubmitCustomLink,
  onRemove,
}) => {
  const carouselItems = useMemo(() => items.slice(0, 5), [items]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isDropActive, setIsDropActive] = useState(false);
  const [showCustomLink, setShowCustomLink] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);
  const folderPicker = useRef<HTMLInputElement>(null);
  const selection = useRef<AbortController | null>(null);
  const [matching, setMatching] = useState(false);
  const [pickError, setPickError] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const prefersReducedMotion = Boolean(useReducedMotion());
  const modalMotion = getMenuSurfaceMotionSpec(true, prefersReducedMotion);

  // Focus initial slide when modal opens
  useEffect(() => {
    if (!open) return;
    const idx = findInitialCarouselIndex(carouselItems, initialFileId);
    setActiveIndex(idx >= 0 ? idx : 0);
    setSlideDir(1);
    setIsDropActive(false);
    setShowCustomLink(false);
  }, [open, initialFileId, carouselItems.length]);

  // Clamp activeIndex if carouselItems shrinks externally
  useEffect(() => {
    if (!open) return;
    if (carouselItems.length === 0) {
      onClose();
      return;
    }
    if (activeIndex >= carouselItems.length) {
      setActiveIndex(carouselItems.length - 1);
    }
  }, [open, carouselItems.length, activeIndex, onClose]);

  const activeItem = open && carouselItems.length > 0 ? carouselItems[activeIndex] ?? carouselItems[0] : null;

  useEffect(() => {
    setMatching(false);
    setPickError('');
    return () => selection.current?.abort();
  }, [open, activeItem?.record.fileId]);

  const chooseFiles = async (files: File[], record: ResumeRecord, folder = false) => {
    if (!files.length) return;
    selection.current?.abort();
    const request = new AbortController();
    selection.current = request;
    setMatching(true);
    setPickError('');
    try {
      await onReimport(files, record, folder, request.signal);
    } catch (error) {
      if (!request.signal.aborted) setPickError(error instanceof Error ? error.message : 'Could not open this selection.');
    } finally {
      if (!request.signal.aborted) setMatching(false);
    }
  };

  // Sync link input with currently selected carousel item
  useEffect(() => {
    if (!activeItem) return;
    setLinkInput(activeItem.record.sourceUrl ?? '');
    setLinkError(null);
    setShowCustomLink(activeItem.record.sourceKind === 'magnet');
  }, [activeItem?.record.fileId, activeItem?.record.sourceUrl, activeItem?.record.sourceKind]);

  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Keyboard navigation: Escape to close, Tab focus trap, Left/Right arrows to browse carousel
  useEffect(() => {
    if (!open || !activeItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const nodes = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (nodes.length > 0) {
          const first = nodes[0];
          const last = nodes[nodes.length - 1];
          const activeEl = document.activeElement as HTMLElement | null;
          if (e.shiftKey && (activeEl === first || activeEl === dialogRef.current || !dialogRef.current.contains(activeEl))) {
            e.preventDefault();
            last.focus();
            return;
          }
          if (!e.shiftKey && (activeEl === last || !dialogRef.current.contains(activeEl))) {
            e.preventDefault();
            first.focus();
            return;
          }
        }
      }

      if (!isEditable && carouselItems.length > 1) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setSlideDir(-1);
          setActiveIndex((prev) => stepCarouselIndex(prev, carouselItems.length, -1));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setSlideDir(1);
          setActiveIndex((prev) => stepCarouselIndex(prev, carouselItems.length, 1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, activeItem, carouselItems.length, onClose]);

  // Keep active filmstrip thumbnail centered in horizontal scroll on narrow screens
  useEffect(() => {
    if (!open) return;
    const node = slideRefs.current[activeIndex];
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [open, activeIndex]);

  // Focus dialog container cleanly on open and restore focus to trigger on close
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      dialogRef.current?.focus({ preventScroll: true });
    }, 30);
    return () => {
      window.clearTimeout(timer);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [open]);

  const renderModalContent = (current: RecentlyWatchedItem) => {
    const { record, title, subtitle, progressPct } = current;
    const isRecovery = recoveryId === record.fileId;
    const local = !record.sourceKind || record.sourceKind === 'file';
    const isInstantReady = !isRecovery && Boolean(readyFileIds?.has(record.fileId));
    const isSavedStreamUrl = record.sourceKind === 'url' && Boolean(record.sourceUrl);
    const canSingleClickPlay = isInstantReady || isSavedStreamUrl;
    const savedSpotLabel = record.completed ? '0:00' : formatTime(record.positionSec);
    const spotTimeText = record.completed
      ? 'Finished'
      : record.durationSec > 0
        ? `${formatTime(record.positionSec)} / ${formatTime(record.durationSec)}`
        : formatTime(record.positionSec);

    const handlePrimaryJump = (targetItem: RecentlyWatchedItem) => {
      const rec = targetItem.record;
      if (recoveryId !== rec.fileId && readyFileIds?.has(rec.fileId)) {
        onJumpInstant(targetItem);
        return;
      }
      if (rec.sourceKind === 'url' && rec.sourceUrl) {
        onResumeUrl(rec.sourceUrl, rec);
        return;
      }
      if (rec.sourceKind === 'magnet' && rec.sourceUrl) {
        const err = onSubmitCustomLink(rec.sourceUrl, rec);
        if (err) {
          setShowCustomLink(true);
          setLinkError(err);
        }
        return;
      }
      if (rec.fileId !== record.fileId) setActiveIndex(carouselItems.indexOf(targetItem));
      filePicker.current?.click();
    };

    const handleStep = (delta: 1 | -1) => {
      setSlideDir(delta);
      setActiveIndex((prev) => stepCarouselIndex(prev, carouselItems.length, delta));
    };

    const handleSelectSlide = (idx: number) => {
      if (idx === activeIndex) return;
      setSlideDir(idx > activeIndex ? 1 : -1);
      setActiveIndex(idx);
    };

    const handleLinkSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const err = onSubmitCustomLink(linkInput, record);
      if (err) {
        setLinkError(err);
      } else {
        setLinkError(null);
      }
    };

    const handleRemoveCurrent = () => {
      const { nextItems, nextIndex } = resolveCarouselIndexAfterRemoval(
        carouselItems,
        record.fileId,
        activeIndex
      );
      onRemove(record.fileId);
      if (nextItems.length === 0 || nextIndex < 0) {
        onClose();
      } else {
        setActiveIndex(nextIndex);
      }
    };

    return (
      <motion.div
        key="continue-watching-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="continue-watching-modal-title"
        data-testid="continue-watching-modal"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: LAYOUT_SETTLE_EASE }}
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#030712]/82 backdrop-blur-sm overflow-y-auto"
        onClick={onClose}
      >
        <motion.div
          ref={dialogRef}
          tabIndex={-1}
          data-surface-motion={prefersReducedMotion ? 'reduced' : 'spring'}
          initial={modalMotion.initial}
          animate={{
            ...modalMotion.animate,
            transition: modalMotion.enterTransition,
          }}
          exit={{
            ...modalMotion.exit,
            transition: modalMotion.exitTransition,
          }}
          onClick={(e) => e.stopPropagation()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDropActive(true);
          }}
          onDragLeave={() => setIsDropActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDropActive(false);
            const f = e.dataTransfer?.files?.[0];
            if (f) {
              void chooseFiles([f], record);
            }
          }}
          className={`w-full max-w-2xl max-h-[94dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#0F172A] border shadow-[0_28px_80px_rgba(3,7,18,0.88)] outline-none focus-visible:!outline-none transition-colors ${
            isDropActive ? 'border-[#38BDF8] ring-2 ring-[#38BDF8]/35' : 'border-[rgba(186,230,253,0.16)]'
          }`}
        >
        {/* Top Modal Header Bar */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[rgba(186,230,253,0.10)] bg-[#030712]/45">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span className="font-display text-sm font-semibold text-[#F8FAFC] truncate">
              Continue Watching
            </span>
            <span
              data-testid="continue-carousel-counter"
              className="text-xs font-mono tabular-nums text-[#94A3B8] shrink-0"
            >
              {activeIndex + 1} / {carouselItems.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {carouselItems.length > 1 && (
              <>
                <button
                  type="button"
                  data-testid="continue-carousel-prev"
                  onClick={() => handleStep(-1)}
                  aria-label="Previous recently watched video"
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[#E2E8F0] hover:text-[#BAE6FD] flex items-center justify-center transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-testid="continue-carousel-next"
                  onClick={() => handleStep(1)}
                  aria-label="Next recently watched video"
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.12)] text-[#E2E8F0] hover:text-[#BAE6FD] flex items-center justify-center transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Continue Watching dialog"
              data-testid="continue-modal-close-btn"
              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F8FAFC] flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Hero Slide Stage */}
        <div className="relative w-full aspect-video max-h-[300px] bg-[#030712] overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={record.fileId}
              initial={{ opacity: 0, x: slideDir * 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: slideDir * -28 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full h-full flex items-center justify-center group"
            >
              {record.thumbnailDataUrl ? (
                <img
                  src={record.thumbnailDataUrl}
                  alt={`Saved frame from ${title} at ${formatTime(record.positionSec)}`}
                  data-testid="continue-modal-thumb"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-[#64748B]">
                  {record.sourceKind === 'magnet' ? (
                    <Magnet className="w-9 h-9 text-[#38BDF8]/70" />
                  ) : record.sourceKind === 'url' ? (
                    <Globe className="w-9 h-9 text-[#38BDF8]/70" />
                  ) : (
                    <Film className="w-9 h-9 text-[#38BDF8]/70" />
                  )}
                  <span className="text-xs font-mono tabular-nums text-[#BAE6FD]">
                    Saved spot at {savedSpotLabel}
                  </span>
                </div>
              )}

              {/* Clickable hero frame with hover/focus play reveal so the scene stays unobstructed at rest */}
              <button
                type="button"
                onClick={() => handlePrimaryJump(current)}
                aria-label={`Jump into ${title} at ${savedSpotLabel}`}
                className="absolute inset-0 flex items-center justify-center bg-transparent hover:bg-[#030712]/28 focus-visible:bg-[#030712]/28 transition-colors cursor-pointer"
              >
                <span className="w-13 h-13 rounded-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] flex items-center justify-center shadow-[0_8px_28px_rgba(3,7,18,0.7)] opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100 group-focus-within:opacity-100 group-focus-within:scale-100 transition-all duration-200">
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                </span>
              </button>

              {/* Measured bottom gradient scrim */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#030712]/96 via-[#030712]/65 to-transparent"
              />

              {/* Slide metadata & prominent saved timestamp */}
              <div className="pointer-events-none absolute inset-x-4 sm:inset-x-5 bottom-3.5 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <h2
                    id="continue-watching-modal-title"
                    data-testid="continue-modal-active-title"
                    className="font-display text-lg sm:text-xl font-semibold text-[#F8FAFC] truncate"
                  >
                    {title}
                  </h2>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#CBD5E1]">
                    {subtitle && (
                      <>
                        <span className="text-[#BAE6FD] font-medium">{subtitle}</span>
                        <span aria-hidden="true" className="text-[#64748B]">·</span>
                      </>
                    )}
                    <span>
                      {isInstantReady
                        ? 'Loaded in queue'
                        : record.sourceKind === 'url'
                          ? 'Stream URL'
                          : record.sourceKind === 'magnet'
                            ? 'Magnet / Torrent'
                            : 'Local file'}
                    </span>
                    <span aria-hidden="true" className="text-[#64748B]">·</span>
                    <span>{formatRelativeWatchedTime(record.updatedAt)}</span>
                  </div>
                </div>

                <div
                  data-testid="continue-modal-active-timestamp"
                  className="shrink-0 text-right bg-[#030712]/88 border border-[#38BDF8]/30 rounded-xl px-2.5 py-1.5"
                >
                  <div className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-[#BAE6FD]">
                    {spotTimeText}
                  </div>
                  {record.durationSec > 0 && !record.completed && (
                    <div className="font-mono text-[10px] tabular-nums text-[#94A3B8]">
                      {progressPct}% watched
                    </div>
                  )}
                </div>
              </div>

              {/* Sky-blue progress bar */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-[#1E293B]">
                <div
                  style={{ width: `${record.completed ? 100 : progressPct}%` }}
                  className="h-full bg-gradient-to-r from-[#38BDF8] to-[#60A5FA]"
                />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* 5-Video Carousel Filmstrip Rail (all saved timestamps visible at a glance) */}
        {carouselItems.length > 1 && (
          <div
            data-testid="continue-carousel-strip"
            role="tablist"
            aria-label="5 most recently watched videos"
            className="px-4 sm:px-5 pt-3.5 pb-1 bg-[#030712]/35 border-b border-[rgba(186,230,253,0.08)]"
          >
            <div className="flex items-stretch gap-2.5 overflow-x-auto pb-2.5 hp-scroll">
              {carouselItems.map((slide, idx) => {
                const isSelected = idx === activeIndex;
                const slideTime = slide.record.completed
                  ? 'Done'
                  : formatTime(slide.record.positionSec);
                const slideReady =
                  Boolean(readyFileIds?.has(slide.record.fileId)) ||
                  (slide.record.sourceKind === 'url' && Boolean(slide.record.sourceUrl));

                return (
                  <div
                    key={slide.record.fileId}
                    ref={(el) => {
                      slideRefs.current[idx] = el;
                    }}
                    data-testid={`continue-carousel-slide-${idx}`}
                    className={`group/card relative w-[132px] sm:w-auto sm:flex-1 sm:min-w-0 shrink-0 rounded-xl overflow-hidden border transition-all ${
                      isSelected
                        ? 'border-[#38BDF8] bg-[#1E293B]/90 ring-1 ring-[#38BDF8]/40'
                        : 'border-[rgba(186,230,253,0.10)] bg-[#030712]/65 hover:border-[rgba(186,230,253,0.28)]'
                    }`}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-label={`${slide.title} saved at ${slideTime}`}
                      onClick={() => handleSelectSlide(idx)}
                      className="w-full text-left flex flex-col rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8]/85"
                    >
                      <div className="relative w-full aspect-video bg-[#030712] overflow-hidden flex items-center justify-center">
                        {slide.record.thumbnailDataUrl ? (
                          <img
                            src={slide.record.thumbnailDataUrl}
                            alt=""
                            className="w-full h-full object-cover transition-transform duration-300 group-hover/card:scale-[1.04]"
                          />
                        ) : (
                          <Film className="w-4 h-4 text-[#38BDF8]/60" />
                        )}

                        {/* Prominent saved timestamp on every carousel thumbnail */}
                        <span
                          data-testid={`continue-carousel-time-${idx}`}
                          className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#030712]/90 font-mono text-[10px] font-semibold tabular-nums text-[#BAE6FD]"
                        >
                          {slideTime}
                        </span>

                        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1E293B]">
                          <div
                            style={{ width: `${slide.record.completed ? 100 : slide.progressPct}%` }}
                            className="h-full bg-[#38BDF8]"
                          />
                        </div>
                      </div>

                      <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                        <span
                          className={`text-[11px] font-medium truncate ${
                            isSelected ? 'text-[#F8FAFC]' : 'text-[#CBD5E1]'
                          }`}
                        >
                          {slide.title}
                        </span>
                        {slideReady && (
                          <span
                            title="Ready for instant 1-click resume"
                            className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] shrink-0"
                          />
                        )}
                      </div>
                    </button>

                    {/* Direct single-click jump button revealed cleanly on card hover/focus */}
                    <button
                      type="button"
                      data-testid={`continue-carousel-quickplay-${idx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePrimaryJump(slide);
                      }}
                      aria-label={`Resume ${slide.title} at ${slideTime}`}
                      title={`Jump in at ${slideTime}`}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[#030712]/88 hover:bg-[#38BDF8] text-[#BAE6FD] hover:text-[#030712] flex items-center justify-center opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100 focus-visible:opacity-100 transition-all shadow"
                    >
                      <Play className="w-3 h-3 fill-current ml-0.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Video Action Body */}
        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Separate inputs keep cancelled picks from carrying a timestamp into the next file. */}
          <input
            type="file" hidden ref={filePicker} data-testid="continue-file-input"
            onChange={event => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              void chooseFiles(files, record);
            }}
          />
          {local && (
            <>
              <input
                type="file" hidden multiple ref={folderPicker} data-testid="continue-folder-input"
                {...{ webkitdirectory: '' }}
                onChange={event => {
                  const files = Array.from(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  void chooseFiles(files, record, true);
                }}
              />
              <button
                type="button"
                data-testid="continue-modal-pick-folder-btn"
                disabled={matching}
                className="w-full min-h-[52px] flex items-center gap-3 rounded-xl bg-sky-400/10 hover:bg-sky-400/20 border border-sky-400/30 px-4 py-2.5 text-left text-sky-100 disabled:opacity-60"
                onClick={() => folderPicker.current?.click()}
              >
                <FolderOpen className="w-5 h-5 shrink-0 text-sky-400" />
                <span>
                  <span className="block text-sm font-semibold">{matching ? 'Finding episode…' : 'Reimport folder'}</span>
                  <span className="block text-xs text-slate-300 mt-0.5">
                    {isRecovery ? 'Player reloaded. ' : ''}Choose the season folder to resume at {savedSpotLabel} with the episode list and subtitles.
                  </span>
                </span>
              </button>
            </>
          )}
          {pickError && <p role="alert" data-testid="continue-pick-error" className="text-sm text-amber-200">{pickError}</p>}
          {/* Primary single-click Jump Back In CTA */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {canSingleClickPlay ? (
              <>
                <button
                  type="button"
                  data-testid="continue-modal-resume-url-btn"
                  onClick={() => handlePrimaryJump(current)}
                  className="flex-1 min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] active:scale-[0.99] text-[#030712] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap shadow-lg shadow-black/35"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {isInstantReady
                    ? `Jump Back In at ${savedSpotLabel}`
                    : `Resume Stream at ${savedSpotLabel}`}
                </button>
                <button
                  type="button"
                  data-testid="continue-modal-pick-file-btn"
                  onClick={() => filePicker.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#283548] border border-[rgba(186,230,253,0.14)] text-xs font-medium text-[#E2E8F0] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <FolderOpen className="w-4 h-4 text-[#38BDF8]" />
                  Local File
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="continue-modal-pick-file-btn"
                onClick={() => handlePrimaryJump(current)}
                className="w-full min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:from-[#7DD3FC] hover:to-[#93C5FD] active:scale-[0.99] text-[#030712] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all shadow-lg shadow-black/35"
              >
                {record.sourceKind === 'magnet' ? (
                  <Magnet className="w-4 h-4 shrink-0" />
                ) : (
                  <FolderOpen className="w-4 h-4 shrink-0" />
                )}
                <span className="truncate">
                  {isDropActive
                    ? `Drop file to jump to ${savedSpotLabel}`
                    : record.sourceKind === 'magnet'
                      ? `Open Magnet Link (${savedSpotLabel})`
                      : `Select "${record.fileName}" · Jump to ${savedSpotLabel}`}
                </span>
              </button>
            )}
          </div>

          {/* Concise contextual helper + optional custom link disclosure */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              {canSingleClickPlay
                ? 'Ready for instant 1-click playback — or drop a local replacement file here.'
                : local ? 'On iPad, choose the folder in Files if the MKV is grayed out.' : 'Choose a file or enter a link.'}
            </span>
            <button
              type="button"
              onClick={() => setShowCustomLink((v) => !v)}
              className="text-[#BAE6FD] hover:text-[#38BDF8] font-medium transition-colors shrink-0"
            >
              {showCustomLink ? 'Hide link input' : 'Use stream / magnet link'}
            </button>
          </div>

          {/* Optional direct URL / Magnet link override */}
          {showCustomLink && (
            <form
              onSubmit={handleLinkSubmit}
              className="pt-3 border-t border-[rgba(186,230,253,0.10)] space-y-2"
            >
              <label
                htmlFor="continue-modal-link-input"
                className="block text-xs font-medium text-[#CBD5E1]"
              >
                Resume from a direct URL or magnet link
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Link2 className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="continue-modal-link-input"
                    data-testid="continue-modal-link-input"
                    type="text"
                    value={linkInput}
                    onChange={(e) => {
                      setLinkInput(e.target.value);
                      if (linkError) setLinkError(null);
                    }}
                    placeholder="https://… (.mp4, .mkv, .m3u8, .mpd) or magnet:?xt=…"
                    className="w-full h-10 pl-8 pr-3 rounded-xl bg-[#030712] border border-[rgba(186,230,253,0.14)] focus:border-[#38BDF8] text-xs text-[#F8FAFC] placeholder:text-[#64748B] outline-none transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="continue-modal-link-submit"
                  className="min-h-[40px] px-4 rounded-xl bg-[#1E293B] hover:bg-[#38BDF8]/20 border border-[rgba(186,230,253,0.16)] text-xs font-semibold text-[#BAE6FD] whitespace-nowrap shrink-0 transition-colors"
                >
                  Open Link
                </button>
              </div>
              {linkError && (
                <p
                  role="alert"
                  data-testid="continue-modal-link-error"
                  className="text-xs text-rose-300"
                >
                  {linkError}
                </p>
              )}
            </form>
          )}

          {/* Footer actions */}
          <div className="pt-2.5 border-t border-[rgba(186,230,253,0.08)] flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="continue-modal-remove-btn"
              onClick={handleRemoveCurrent}
              className="min-h-[34px] px-2.5 rounded-lg text-xs text-[#94A3B8] hover:text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove from Continue Watching
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] px-3 rounded-lg text-xs font-medium text-[#CBD5E1] hover:text-[#F8FAFC] hover:bg-[#1E293B] transition-colors"
            >
              Close
            </button>
          </div>
        </div>
        </motion.div>
      </motion.div>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>{open && activeItem ? renderModalContent(activeItem) : null}</AnimatePresence>
    </MotionConfig>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Clock, X } from 'lucide-react';
import { formatTime } from '../lib/format';
import { getMenuSurfaceMotionSpec } from '../lib/layoutTransitionLogic';
import { parseTimestampJumpInput } from '../lib/playbackToolsLogic';

interface GoToTimePopoverProps {
  open: boolean;
  currentTime: number;
  duration: number;
  shortcutLabel?: string;
  onJump: (targetSec: number) => void;
  onClose: () => void;
}

const PERCENT_QUICK_STOPS = [25, 50, 75] as const;

/**
 * Compact, spring-animated timestamp jump popover anchored above the TransportBar time display.
 * Accepts MM:SS, HH:MM:SS, seconds, natural duration units (e.g. 4m30s), relative offsets (+30, -15),
 * and duration percentages (50%).
 */
export const GoToTimePopover: React.FC<GoToTimePopoverProps> = ({
  open,
  currentTime,
  duration,
  shortcutLabel = 'G',
  onJump,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [draft, setDraft] = useState('');
  const [submittedError, setSubmittedError] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      setDraft('');
      setSubmittedError(null);
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    }, 24);

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (containerRef.current?.contains(target)) return;
      if (target.closest('[data-testid="time-mode-toggle"]')) return;
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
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
  }, [open]);

  const parsed = useMemo(() => {
    if (!draft.trim()) return null;
    return parseTimestampJumpInput(draft, currentTime, duration);
  }, [draft, currentTime, duration]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const result = parseTimestampJumpInput(draft, currentTime, duration);
    if (!result.ok) {
      setSubmittedError(result.error);
      return;
    }
    onJump(result.targetSec);
    onClose();
  };

  const prefersReducedMotion = Boolean(useReducedMotion());
  const popoverMotion = getMenuSurfaceMotionSpec(false, prefersReducedMotion);
  const hasDuration = Number.isFinite(duration) && duration > 0;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            ref={containerRef}
            role="dialog"
            aria-label="Jump to exact timestamp"
            data-testid="goto-time-popover"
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
            className="pointer-events-auto absolute bottom-full left-3 sm:left-5 mb-2.5 z-40 w-[min(320px,calc(100vw-24px))] rounded-2xl bg-[#0F172A]/96 backdrop-blur-xl border border-[rgba(186,230,253,0.18)] shadow-[0_20px_50px_rgba(3,7,18,0.82)] overflow-hidden origin-bottom-left"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[rgba(186,230,253,0.10)] bg-[#030712]/45">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <h3 className="text-xs font-semibold text-[#F8FAFC] tracking-tight truncate">
                  Jump to timestamp
                </h3>
                {shortcutLabel && shortcutLabel !== 'Unbound' && (
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-[#1E293B] border border-[rgba(186,230,253,0.14)] font-mono text-[10px] text-[#94A3B8]">
                    {shortcutLabel}
                  </kbd>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close jump to timestamp"
                className="min-h-[28px] min-w-[28px] rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#1E293B] flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="p-3 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (submittedError) setSubmittedError(null);
                  }}
                  placeholder={`e.g. ${formatTime(Math.min(duration || 120, Math.max(8, Math.round(currentTime + 30))))}, +30, 50%`}
                  aria-label="Target timestamp, relative offset, or percentage"
                  data-testid="goto-time-input"
                  className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#030712]/75 border border-[rgba(186,230,253,0.16)] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/40 focus:border-[#38BDF8]/75 font-mono text-xs tabular-nums text-[#F8FAFC] placeholder:text-[#64748B]"
                />
                <button
                  type="submit"
                  data-testid="goto-time-submit"
                  disabled={!draft.trim() || (parsed !== null && !parsed.ok)}
                  className="min-h-[36px] px-3 rounded-lg bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] hover:brightness-105 disabled:opacity-40 text-xs font-semibold text-[#030712] inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all"
                >
                  Go
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Live preview or inline validation */}
              <div className="min-h-[18px] flex items-center justify-between gap-2 text-[11px]">
                {submittedError ? (
                  <span data-testid="goto-time-error" className="text-rose-300">
                    {submittedError}
                  </span>
                ) : parsed && parsed.ok ? (
                  <span data-testid="goto-time-preview" className="text-[#BAE6FD] font-mono tabular-nums">
                    → {formatTime(parsed.targetSec)}
                    {parsed.clamped ? ' (clamped to bounds)' : ''}
                  </span>
                ) : parsed && !parsed.ok ? (
                  <span data-testid="goto-time-error" className="text-amber-300/90">
                    {parsed.error}
                  </span>
                ) : (
                  <span className="text-[#94A3B8]">
                    MM:SS · HH:MM:SS · +30 / -15 · 50%
                  </span>
                )}
              </div>

              {/* Quick milestone jumps when duration is known */}
              {hasDuration && (
                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[rgba(186,230,253,0.08)]">
                  <span className="text-[11px] text-[#94A3B8]">Quick jump</span>
                  <div className="flex items-center gap-1">
                    {PERCENT_QUICK_STOPS.map((pct) => {
                      const sec = (pct / 100) * duration;
                      return (
                        <button
                          key={pct}
                          type="button"
                          data-testid={`goto-time-pct-${pct}`}
                          onClick={() => {
                            onJump(sec);
                            onClose();
                          }}
                          title={`Jump to ${pct}% (${formatTime(sec)})`}
                          className="min-h-[28px] px-2 rounded-md bg-[#1E293B] hover:bg-[#38BDF8]/20 text-[11px] font-mono tabular-nums text-[#CBD5E1] hover:text-[#BAE6FD] transition-colors"
                        >
                          {pct}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};

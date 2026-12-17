import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type Transition,
  type Variants,
} from 'motion/react';
import {
  DRAWER_CONTENT_SPRING,
  DRAWER_SLIDE_SPRING,
  LAYOUT_SETTLE_EASE,
  getOverlayPresentationMotionSpec,
  resolveOverlayPresentation,
  shouldDismissDrawerOnSwipe,
  type OverlayPresentation,
} from '../lib/layoutTransitionLogic';

interface OverlayShellProps {
  open: boolean;
  title: string;
  subtitle?: string;
  clearBackdrop?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  widthClass?: string;
  modal?: boolean;
  /** 'drawer' docks full-height along the viewport edge on iPad/desktop (e.g. Episode Queue). */
  variant?: 'side-menu' | 'drawer';
  ariaLabel?: string;
  /** Temporarily disables Escape-to-close (e.g. while capturing a keyboard shortcut binding). */
  disableEscapeClose?: boolean;
}

interface OverlayShellSurfaceProps {
  title: string;
  subtitle?: string;
  clearBackdrop?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  align: 'left' | 'right' | 'center';
  widthClass: string;
  modal: boolean;
  variant: 'side-menu' | 'drawer';
  ariaLabel?: string;
  presentation: OverlayPresentation;
  prefersReducedMotion: boolean;
  onPrepareSwipeExitVelocity: (velocity: number) => void;
  panelRef: React.RefObject<HTMLDivElement | null>;
}

const OverlayShellSurface: React.FC<OverlayShellSurfaceProps> = ({
  title,
  subtitle,
  clearBackdrop = false,
  onClose,
  children,
  align,
  widthClass,
  modal,
  variant,
  ariaLabel,
  presentation,
  prefersReducedMotion,
  onPrepareSwipeExitVelocity,
  panelRef,
}) => {
  const isPresent = useIsPresent();
  const isSideDrawer = presentation === 'side-drawer';
  const isBottomSheet = presentation === 'bottom-sheet';
  const isSpringDrawer = isSideDrawer || isBottomSheet;

  // Inner swipe-to-dismiss offsets (decoupled from outer AnimatePresence entrance/exit transform)
  const swipeX = useMotionValue(0);
  const swipeY = useMotionValue(0);
  const swipeStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    velocityX: number;
    velocityY: number;
    axis: 'x' | 'y';
  } | null>(null);

  // Continuously attenuate backdrop opacity while dragging the drawer/sheet toward dismissal
  const backdropDragOpacityX = useTransform(
    swipeX,
    align === 'left' ? [-260, 0] : [0, 260],
    align === 'left' ? [0.22, 1] : [1, 0.22]
  );
  const backdropDragOpacityY = useTransform(swipeY, [0, 240], [1, 0.22]);
  const activeBackdropDragOpacity = isBottomSheet
    ? backdropDragOpacityY
    : presentation === 'modal'
      ? undefined
      : backdropDragOpacityX;

  const surfaceMotion = useMemo(
    () => getOverlayPresentationMotionSpec(presentation, align, prefersReducedMotion),
    [presentation, align, prefersReducedMotion]
  );

  const isSpringExit =
    !prefersReducedMotion &&
    typeof surfaceMotion.exitTransition === 'object' &&
    'x' in surfaceMotion.exitTransition &&
    surfaceMotion.exitTransition.x.type === 'spring';

  const surfaceVariants: Variants = useMemo(
    () => ({
      initial: surfaceMotion.initial,
      animate: {
        ...surfaceMotion.animate,
        transition: surfaceMotion.enterTransition as Transition,
      },
      exit: (exitVelocity: number = 0) => {
        const spec = getOverlayPresentationMotionSpec(
          presentation,
          align,
          prefersReducedMotion,
          exitVelocity
        );
        return {
          ...spec.exit,
          transition: spec.exitTransition as Transition,
        };
      },
    }),
    [surfaceMotion, presentation, align, prefersReducedMotion]
  );

  const alignPos =
    align === 'center'
      ? 'md:left-1/2 md:-translate-x-1/2 md:bottom-auto md:top-1/2 md:-translate-y-1/2'
      : isSideDrawer
        ? align === 'left'
          ? 'md:left-3 md:top-3 md:bottom-3'
          : 'md:right-3 md:top-3 md:bottom-3'
        : align === 'left'
          ? 'md:left-4 md:bottom-[104px]'
          : 'md:right-4 md:bottom-[104px]';

  // Touch & pointer swipe-to-dismiss on the drawer header or grabber handle
  const handleSwipePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (presentation === 'modal' || !isPresent) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select, textarea, a')) return;

    const axis: 'x' | 'y' = isBottomSheet ? 'y' : 'x';
    swipeStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityX: 0,
      velocityY: 0,
      axis,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic pointer events
    }
  };

  const handleSwipePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = swipeStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - st.lastTime) / 1000;
    st.velocityX = (e.clientX - st.lastX) / dt;
    st.velocityY = (e.clientY - st.lastY) / dt;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.lastTime = now;

    if (st.axis === 'y') {
      const dy = e.clientY - st.startY;
      swipeY.set(dy >= 0 ? dy : dy * 0.2);
    } else {
      const dx = e.clientX - st.startX;
      const dir = align === 'left' ? -1 : 1;
      const signed = dx * dir;
      swipeX.set(signed >= 0 ? dx : dx * 0.2);
    }
  };

  const finishSwipe = (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    const st = swipeStateRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    swipeStateRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const offsetX = e.clientX - st.startX;
    const offsetY = e.clientY - st.startY;
    if (
      !cancelled &&
      shouldDismissDrawerOnSwipe({
        presentation,
        align,
        offsetX,
        offsetY,
        velocityX: st.velocityX,
        velocityY: st.velocityY,
      })
    ) {
      const releaseVelocity = st.axis === 'y' ? st.velocityY : st.velocityX;
      onPrepareSwipeExitVelocity(releaseVelocity);
      onClose();
      return;
    }

    const settle = prefersReducedMotion
      ? { duration: 0.08, ease: LAYOUT_SETTLE_EASE }
      : DRAWER_SLIDE_SPRING;
    animate(swipeX, 0, settle);
    animate(swipeY, 0, settle);
  };

  const outerSizingClass = isSideDrawer
    ? `relative md:fixed ${alignPos} z-10 w-full ${widthClass} md:max-w-[calc(100vw-24px)] max-h-[82dvh] md:max-h-none md:h-auto flex flex-col transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform`
    : `relative md:fixed ${alignPos} z-10 w-full ${widthClass} md:max-w-[calc(100vw-32px)] max-h-[82dvh] md:max-h-[74dvh] flex flex-col will-change-transform`;

  const innerSurfaceClass = isSideDrawer
    ? 'relative flex-1 min-h-0 max-h-[82dvh] md:max-h-none md:h-full flex flex-col bg-[#0B1324]/95 backdrop-blur-xl border-t md:border border-[rgba(186,230,253,0.16)] rounded-t-2xl md:rounded-2xl shadow-[0_24px_64px_rgba(3,7,18,0.82)] overflow-hidden pb-safe md:pb-0 focus-visible:!outline-none'
    : modal
      ? 'relative flex-1 min-h-0 max-h-[82dvh] md:max-h-[74dvh] flex flex-col bg-[#0F172A] border-t md:border border-[rgba(186,230,253,0.14)] rounded-t-2xl md:rounded-xl shadow-2xl shadow-black/70 overflow-hidden pb-safe md:pb-0 focus-visible:!outline-none'
      : `relative flex-1 min-h-0 max-h-[82dvh] md:max-h-[74dvh] flex flex-col border-t md:border border-[rgba(186,230,253,0.15)] rounded-t-2xl md:rounded-xl overflow-hidden pb-safe md:pb-0 focus-visible:!outline-none ${
          clearBackdrop
            ? 'bg-[#0F172A]'
            : 'bg-[#0F172A]/96 backdrop-blur-xl shadow-[0_20px_52px_rgba(3,7,18,0.78)]'
        }`;

  return (
    <div
      data-testid="overlay-shell-root"
      data-drawer-present={isPresent ? 'true' : 'false'}
      className={`fixed inset-0 z-[60] isolate flex items-end md:block overflow-hidden ${
        isPresent ? '' : 'pointer-events-none'
      }`}
      role="presentation"
    >
      {/* Backdrop (becomes non-blocking immediately on close and responds live to drag-to-dismiss) */}
      <motion.div
        data-testid="overlay-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{
          duration: prefersReducedMotion ? 0.08 : isSpringDrawer ? 0.24 : 0.2,
          ease: LAYOUT_SETTLE_EASE,
        }}
        className={`fixed inset-0 ${isPresent ? '' : 'pointer-events-none'}`}
        onClick={isPresent ? onClose : undefined}
        aria-hidden="true"
      >
        <motion.div
          style={activeBackdropDragOpacity ? { opacity: activeBackdropDragOpacity } : undefined}
          className={`w-full h-full ${
            clearBackdrop
              ? 'bg-transparent'
              : modal
                ? 'bg-black/68 backdrop-blur-xs'
                : isSideDrawer
                  ? 'bg-black/44 md:bg-black/32 md:backdrop-blur-[2px]'
                  : 'bg-black/42 md:bg-black/20'
          }`}
        />
      </motion.div>

      {/* Outer Animated Slide / Spring Container */}
      <motion.div
        data-surface-kind={modal ? 'modal' : variant === 'drawer' ? 'drawer' : 'popover'}
        data-surface-presentation={presentation}
        data-surface-align={align}
        data-surface-motion={prefersReducedMotion ? 'reduced' : 'spring'}
        data-drawer-exit-motion={isSpringExit ? 'spring' : 'tween'}
        data-drawer-present={isPresent ? 'true' : 'false'}
        variants={surfaceVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        className={`${outerSizingClass} ${
          modal
            ? 'origin-bottom md:origin-center'
            : align === 'left'
              ? 'origin-bottom md:origin-left'
              : 'origin-bottom md:origin-right'
        }`}
      >
        {/* Inner Swipe-Responsive Dialog Surface */}
        <motion.div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal={modal ? 'true' : 'false'}
          aria-label={ariaLabel || title}
          style={presentation !== 'modal' ? { x: swipeX, y: swipeY } : undefined}
          className={innerSurfaceClass}
        >
          {/* iPad / tablet vertical edge swipe handle on docked side drawer */}
          {isSideDrawer && (
            <div
              data-testid="drawer-swipe-handle"
              aria-hidden="true"
              onPointerDown={handleSwipePointerDown}
              onPointerMove={handleSwipePointerMove}
              onPointerUp={(e) => finishSwipe(e, false)}
              onPointerCancel={(e) => finishSwipe(e, true)}
              className={`hidden md:flex items-center justify-center absolute top-1/2 -translate-y-1/2 ${
                align === 'left' ? 'right-0' : 'left-0'
              } w-3.5 h-24 z-20 cursor-grab active:cursor-grabbing touch-none group`}
            >
              <span className="w-1 h-10 rounded-full bg-[#BAE6FD]/18 group-hover:bg-[#BAE6FD]/45 transition-colors" />
            </div>
          )}

          {/* Mobile bottom-sheet grab handle */}
          {!modal && (
            <div
              data-testid="sheet-swipe-handle"
              onPointerDown={handleSwipePointerDown}
              onPointerMove={handleSwipePointerMove}
              onPointerUp={(e) => finishSwipe(e, false)}
              onPointerCancel={(e) => finishSwipe(e, true)}
              className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0 touch-none cursor-grab active:cursor-grabbing"
              aria-hidden="true"
            >
              <span className="w-10 h-1 rounded-full bg-[#BAE6FD]/28" />
            </div>
          )}

          {/* Header (supports horizontal swipe-to-dismiss on iPad drawers & side menus) */}
          <div
            onPointerDown={handleSwipePointerDown}
            onPointerMove={handleSwipePointerMove}
            onPointerUp={(e) => finishSwipe(e, false)}
            onPointerCancel={(e) => finishSwipe(e, true)}
            className={`flex items-center justify-between gap-3 px-4 py-3 border-b border-[rgba(186,230,253,0.10)] shrink-0 ${
              presentation !== 'modal' ? 'touch-none select-none' : ''
            }`}
          >
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[#F8FAFC] truncate">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-[#94A3B8] truncate mt-0.5">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="min-h-[44px] min-w-[44px] xl:min-h-[36px] xl:min-w-[36px] flex items-center justify-center rounded-lg text-[#CBD5E1] hover:text-[#BAE6FD] hover:bg-[#38BDF8]/10 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable body with coordinated spring spatial settle for drawers */}
          <div className="flex-1 overflow-y-auto hp-scroll px-4 py-3.5">
            {variant === 'drawer' && !prefersReducedMotion ? (
              <motion.div
                initial={
                  isBottomSheet
                    ? { opacity: 0.72, y: 10 }
                    : { opacity: 0.72, x: align === 'left' ? -14 : 14 }
                }
                animate={{ opacity: 1, x: 0, y: 0 }}
                transition={{
                  x: DRAWER_CONTENT_SPRING,
                  y: DRAWER_CONTENT_SPRING,
                  opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
                }}
              >
                {children}
              </motion.div>
            ) : (
              children
            )}
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
};

/**
 * Adaptive menu & drawer surface:
 * - iPad & desktop (`variant="drawer"`): full-height floating edge drawer with spring physics
 *   on both open and close, velocity-continuous swipe dismissal, and live backdrop attenuation.
 * - iPad & desktop (`variant="side-menu"`): right-anchored side menu sliding smoothly horizontally.
 * - Narrow mobile (< 768px): bottom sheet sliding smoothly up/down with spring close physics.
 * - Modals (`modal`): centered dialog with spring rise, focus containment, and focus restoration.
 */
export const OverlayShell: React.FC<OverlayShellProps> = ({
  open,
  title,
  subtitle,
  clearBackdrop = false,
  onClose,
  children,
  align = 'right',
  widthClass = 'md:w-[360px]',
  modal = false,
  variant = 'side-menu',
  ariaLabel,
  disableEscapeClose = false,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const disableEscapeRef = useRef(disableEscapeClose);
  const exitVelocityRef = useRef<number>(0);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  );

  onCloseRef.current = onClose;
  disableEscapeRef.current = disableEscapeClose;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (open) {
      exitVelocityRef.current = 0;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const timer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable) {
        focusable.focus({ preventScroll: true });
      } else {
        panel.focus({ preventScroll: true });
      }
    }, 30);

    // Attach on document in bubble phase so React child onKeyDown handlers (inline rename
    // inputs, search fields) and window capture listeners (shortcut key capture) can handle
    // Escape first, while still stopping propagation before App.tsx's window bubble listener.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;

      if (e.key === 'Escape') {
        if (disableEscapeRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        exitVelocityRef.current = 0;
        onCloseRef.current();
        return;
      }
      if (modal && e.key === 'Tab' && panelRef.current) {
        const nodes = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown, false);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, false);
      const prev = previousFocusRef.current;
      if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [open, modal]);

  const prevOpenRef = useRef<boolean>(false);
  const openSessionIdRef = useRef<number>(0);
  if (open && !prevOpenRef.current) {
    openSessionIdRef.current += 1;
  }
  prevOpenRef.current = open;

  const prefersReducedMotion = Boolean(useReducedMotion());
  const presentation = resolveOverlayPresentation({ modal, variant, viewportWidth });

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence custom={exitVelocityRef.current}>
        {open && (
          <OverlayShellSurface
            key={`overlay-surface-${openSessionIdRef.current}`}
            title={title}
            clearBackdrop={clearBackdrop}
            subtitle={subtitle}
            onClose={() => onCloseRef.current()}
            align={align}
            widthClass={widthClass}
            modal={modal}
            variant={variant}
            ariaLabel={ariaLabel}
            presentation={presentation}
            prefersReducedMotion={prefersReducedMotion}
            onPrepareSwipeExitVelocity={(vel) => {
              exitVelocityRef.current = vel;
            }}
            panelRef={panelRef}
          >
            {children}
          </OverlayShellSurface>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
};

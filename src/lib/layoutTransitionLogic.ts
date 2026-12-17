import type { ActiveMenuId } from '../types/player';

export type MenuSurfaceKind = 'none' | 'modal' | 'drawer-right' | 'popover-right';

export interface PlayerStageLayoutState {
  surfaceKind: MenuSurfaceKind;
  isRecessed: boolean;
  scale: number;
  translateX: number;
  translateY: number;
  borderRadiusPx: number;
  dimOpacity: number;
}

export type MiniPlayerCorner = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface SpringTransitionSpec {
  type: 'spring';
  stiffness: number;
  damping: number;
  mass: number;
  velocity?: number;
  restDelta?: number;
  restSpeed?: number;
}

export interface TweenTransitionSpec {
  type: 'tween';
  duration: number;
  ease: readonly [number, number, number, number];
}

export type StageMotionTransition = SpringTransitionSpec | TweenTransitionSpec;

export interface MenuSurfaceMotionSpec {
  initial: { opacity: number; y: number; scale: number };
  animate: { opacity: number; y: number; scale: number };
  exit: { opacity: number; y: number; scale: number };
  durationSec: number;
  enterTransition: {
    y: StageMotionTransition;
    scale: StageMotionTransition;
    opacity: TweenTransitionSpec;
  };
  exitTransition: TweenTransitionSpec;
}

/** Shared cinema settle curve across player stage, OverlayShell, ChaptersDropdown, and Settings tabs. */
export const LAYOUT_SETTLE_EASE: readonly [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * Calibrated spring physics presets:
 * - Critically balanced (zeta ~ 0.90–0.94) so transitions feel organic, tactile,
 *   and responsive without cartoonish overshoot or sluggish tail drift.
 */
export const STAGE_OVERLAY_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 360,
  damping: 32,
  mass: 0.85,
  restDelta: 0.001,
  restSpeed: 0.01,
};

export const MINI_PLAYER_LAYOUT_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 340,
  damping: 34,
  mass: 0.92,
  restDelta: 0.25,
  restSpeed: 0.25,
};

/**
 * Critically damped cinema spring for entering and exiting Full-Window / Fullscreen modes
 * (zeta ~ 0.97 — fluid, weightless scale and framing continuity with zero overshoot).
 */
export const FULL_WINDOW_STAGE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 350,
  damping: 34,
  mass: 0.88,
  restDelta: 0.001,
  restSpeed: 0.01,
};

/**
 * Fine-tolerance spring for continuous mini-player corner radius and chrome surface morphing
 * so rounded framing (`0px <-> 16px`) glides smoothly alongside layout FLIP geometry.
 */
export const MINI_PLAYER_BORDER_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 360,
  damping: 35,
  mass: 0.88,
  restDelta: 0.05,
  restSpeed: 0.05,
};

/**
 * Coordinated spring for the IdleStage home surface gliding behind/away from the floating mini-player.
 */
export const IDLE_BACKDROP_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 330,
  damping: 33,
  mass: 0.9,
  restDelta: 0.001,
  restSpeed: 0.01,
};

export const MODAL_SURFACE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.82,
  restDelta: 0.001,
  restSpeed: 0.01,
};

export const POPOVER_SURFACE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 460,
  damping: 35,
  mass: 0.78,
  restDelta: 0.001,
  restSpeed: 0.01,
};

/**
 * Critically damped iPadOS-grade slide spring for the Episode Queue drawer,
 * right-edge side menus, and mobile bottom sheets (zeta ~ 0.97 — silky glide, zero wobble).
 */
export const DRAWER_SLIDE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 370,
  damping: 35,
  mass: 0.88,
  restDelta: 0.5,
  restSpeed: 0.5,
};

/**
 * Crisp critically damped spring for closing the Episodes drawer and bottom sheets
 * (zeta ~ 1.02 — smooth velocity continuity on mid-flight interruptions with zero bounce-back
 * and zero sluggish off-screen tail lag).
 */
export const DRAWER_EXIT_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 460,
  damping: 39,
  mass: 0.8,
  restDelta: 1,
  restSpeed: 4,
};

/**
 * Fine-tolerance spring for subtle drawer depth scaling (`0.992 <-> 1`) so scale
 * animates smoothly instead of snapping early against translation rest thresholds.
 */
export const DRAWER_SCALE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 400,
  damping: 36,
  mass: 0.85,
  restDelta: 0.001,
  restSpeed: 0.01,
};

/**
 * Coordinated inner content & accordion spring inside the Episodes drawer
 * (zeta ~ 0.96 — keeps season disclosures and view switches aligned with the outer shell).
 */
export const DRAWER_CONTENT_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 400,
  damping: 36,
  mass: 0.86,
  restDelta: 0.25,
  restSpeed: 0.25,
};

/**
 * Calibrated springs for EpisodesMenu list rows and poster grid cards:
 * - Entrance spring settles smoothly without wobble (zeta ~ 0.89).
 * - Hover spring provides crisp, immediate tactile elevation (zeta ~ 0.83).
 */
export const EPISODE_ITEM_ENTRANCE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.78,
  restDelta: 0.002,
  restSpeed: 0.02,
};

export const EPISODE_ITEM_HOVER_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 500,
  damping: 30,
  mass: 0.65,
  restDelta: 0.002,
  restSpeed: 0.02,
};

/** Cap stagger cascade so large 40+ episode folders stay snappy and immediately readable. */
export const MAX_EPISODE_STAGGER_ITEMS = 12;

export interface EpisodeItemMotionSpec {
  delaySec: number;
  initial: { opacity: number; x: number; y: number; scale: number };
  animate: { opacity: number; x: number; y: number; scale: number };
  whileHover?: { x?: number; y?: number; scale?: number; transition: StageMotionTransition };
  whileTap?: { scale: number; transition: StageMotionTransition };
  transition: {
    x: StageMotionTransition & { delay?: number };
    y: StageMotionTransition & { delay?: number };
    scale: StageMotionTransition & { delay?: number };
    opacity: TweenTransitionSpec & { delay?: number };
  };
}

/**
 * Pure Framer Motion spec for EpisodesMenu list rows and poster grid cards.
 * Produces capped staggered entrance cascades, compositor-only hover/tap micro-interactions,
 * and a zero-travel reduced-motion fallback.
 */
export function getEpisodeItemMotionSpec(
  viewMode: 'list' | 'grid',
  index: number,
  reducedMotion = false
): EpisodeItemMotionSpec {
  if (reducedMotion) {
    const quickTween: TweenTransitionSpec = {
      type: 'tween',
      duration: 0.08,
      ease: LAYOUT_SETTLE_EASE,
    };
    return {
      delaySec: 0,
      initial: { opacity: 0, x: 0, y: 0, scale: 1 },
      animate: { opacity: 1, x: 0, y: 0, scale: 1 },
      transition: {
        x: quickTween,
        y: quickTween,
        scale: quickTween,
        opacity: quickTween,
      },
    };
  }

  const safeIndex = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  const clampedIndex = Math.min(safeIndex, MAX_EPISODE_STAGGER_ITEMS - 1);
  const stepSec = viewMode === 'grid' ? 0.032 : 0.026;
  const delaySec = Number((0.02 + clampedIndex * stepSec).toFixed(3));

  if (viewMode === 'grid') {
    return {
      delaySec,
      initial: { opacity: 0, x: 0, y: 12, scale: 0.962 },
      animate: { opacity: 1, x: 0, y: 0, scale: 1 },
      whileHover: {
        y: -3,
        scale: 1.018,
        transition: EPISODE_ITEM_HOVER_SPRING,
      },
      whileTap: {
        scale: 0.985,
        transition: EPISODE_ITEM_HOVER_SPRING,
      },
      transition: {
        x: { ...EPISODE_ITEM_ENTRANCE_SPRING, delay: delaySec },
        y: { ...EPISODE_ITEM_ENTRANCE_SPRING, delay: delaySec },
        scale: { ...EPISODE_ITEM_ENTRANCE_SPRING, delay: delaySec },
        opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE, delay: delaySec },
      },
    };
  }

  return {
    delaySec,
    initial: { opacity: 0, x: 4, y: 10, scale: 0.988 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1 },
    whileHover: {
      x: 2,
      y: -1,
      scale: 1.006,
      transition: EPISODE_ITEM_HOVER_SPRING,
    },
    whileTap: {
      scale: 0.992,
      transition: EPISODE_ITEM_HOVER_SPRING,
    },
    transition: {
      x: { ...EPISODE_ITEM_ENTRANCE_SPRING, delay: delaySec },
      y: { ...EPISODE_ITEM_ENTRANCE_SPRING, delay: delaySec },
      scale: { ...EPISODE_ITEM_ENTRANCE_SPRING, delay: delaySec },
      opacity: { type: 'tween', duration: 0.15, ease: LAYOUT_SETTLE_EASE, delay: delaySec },
    },
  };
}

/** Signature asymmetric deceleration curve for compact popover & side-menu exits. */
export const DRAWER_EXIT_EASE: readonly [number, number, number, number] = [0.32, 0.72, 0, 1];

/**
 * Attaches clamped swipe-release pointer velocity to `DRAWER_EXIT_SPRING` so flick-to-dismiss
 * carries natural spatial momentum directly into the closing spring transition.
 */
export function getDrawerExitSpringWithVelocity(
  velocityPxPerSec = 0,
  reducedMotion = false
): StageMotionTransition {
  if (reducedMotion) {
    return { type: 'tween', duration: 0.09, ease: LAYOUT_SETTLE_EASE };
  }
  const safeVel = Number.isFinite(velocityPxPerSec)
    ? Math.max(-2400, Math.min(2400, velocityPxPerSec))
    : 0;
  if (Math.abs(safeVel) < 40) {
    return DRAWER_EXIT_SPRING;
  }
  return {
    ...DRAWER_EXIT_SPRING,
    velocity: safeVel,
  };
}

export const HUD_BADGE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 500,
  damping: 34,
  mass: 0.72,
  restDelta: 0.001,
  restSpeed: 0.01,
};

/**
 * Tactile spring presets for timestamp bookmark confirmation badges and transport markers:
 * slightly livelier than modal surfaces (zeta ~ 0.72–0.76) for a crisp, restrained micro-pop
 * without cartoonish bounce or sluggish tail drift.
 */
export const BOOKMARK_BADGE_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 520,
  damping: 28,
  mass: 0.72,
  restDelta: 0.001,
  restSpeed: 0.01,
};

export const BOOKMARK_MARKER_SPRING: SpringTransitionSpec = {
  type: 'spring',
  stiffness: 480,
  damping: 26,
  mass: 0.7,
  restDelta: 0.001,
  restSpeed: 0.01,
};

export interface BookmarkSaveBadgeMotionSpec {
  initial: { opacity: number; scale: number; y: number };
  animate: { opacity: number; scale: number; y: number };
  exit: { opacity: number; scale: number; y: number };
  transition: {
    scale: StageMotionTransition;
    y: StageMotionTransition;
    opacity: TweenTransitionSpec;
  };
  iconInitialScale: number;
  iconAnimateScale: number;
}

/**
 * Pure motion spec for bookmark saved confirmation badges (center HUD badge,
 * keyboard shortcut toast for `addBookmark`, and inline BookmarksMenu confirmation pill).
 */
export function getBookmarkSaveBadgeMotionSpec(
  reducedMotion = false
): BookmarkSaveBadgeMotionSpec {
  if (reducedMotion) {
    const quickTween: TweenTransitionSpec = {
      type: 'tween',
      duration: 0.1,
      ease: LAYOUT_SETTLE_EASE,
    };
    return {
      initial: { opacity: 0, scale: 1, y: 0 },
      animate: { opacity: 1, scale: 1, y: 0 },
      exit: { opacity: 0, scale: 1, y: 0 },
      transition: {
        scale: quickTween,
        y: quickTween,
        opacity: quickTween,
      },
      iconInitialScale: 1,
      iconAnimateScale: 1,
    };
  }

  return {
    initial: { opacity: 0, scale: 0.84, y: 5 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.94, y: -2 },
    transition: {
      scale: BOOKMARK_BADGE_SPRING,
      y: BOOKMARK_BADGE_SPRING,
      opacity: { type: 'tween', duration: 0.14, ease: LAYOUT_SETTLE_EASE },
    },
    iconInitialScale: 0.68,
    iconAnimateScale: 1,
  };
}

export interface BookmarkMarkerMotionSpec {
  initial: { opacity: number; scale: number };
  animate: { opacity: number; scale: number };
  exit: { opacity: number; scale: number };
  transition: {
    scale: StageMotionTransition;
    opacity: TweenTransitionSpec;
  };
  pulseKeyframes: readonly number[] | null;
  showHaloRing: boolean;
}

/**
 * Pure motion spec for SeekBar transport bookmark markers and toolbar counter badge.
 * Provides a crisp spring scale-in on mount, a subtle emphasis pop + halo ring when
 * a bookmark is newly saved or updated, and a clean reduced-motion fallback.
 */
export function getBookmarkMarkerMotionSpec(
  isJustSaved: boolean,
  reducedMotion = false
): BookmarkMarkerMotionSpec {
  if (reducedMotion) {
    const quickTween: TweenTransitionSpec = {
      type: 'tween',
      duration: 0.1,
      ease: LAYOUT_SETTLE_EASE,
    };
    return {
      initial: { opacity: 0, scale: 1 },
      animate: { opacity: 1, scale: 1 },
      exit: { opacity: 0, scale: 1 },
      transition: {
        scale: quickTween,
        opacity: quickTween,
      },
      pulseKeyframes: null,
      showHaloRing: false,
    };
  }

  return {
    initial: { opacity: 0, scale: 0.35 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.4 },
    transition: {
      scale: BOOKMARK_MARKER_SPRING,
      opacity: { type: 'tween', duration: 0.14, ease: LAYOUT_SETTLE_EASE },
    },
    pulseKeyframes: isJustSaved ? [0.78, 1.32, 1] : null,
    showHaloRing: isJustSaved,
  };
}

export function getStageOverlayTransition(reducedMotion = false): StageMotionTransition {
  if (reducedMotion) {
    return { type: 'tween', duration: 0.08, ease: LAYOUT_SETTLE_EASE };
  }
  return STAGE_OVERLAY_SPRING;
}

export function getMiniPlayerLayoutTransition(reducedMotion = false): StageMotionTransition {
  if (reducedMotion) {
    return { type: 'tween', duration: 0.08, ease: LAYOUT_SETTLE_EASE };
  }
  return MINI_PLAYER_LAYOUT_SPRING;
}

export type PlayerStageMode = 'standard' | 'full-window' | 'mini-player';

export function resolvePlayerStageMode(input: {
  isMiniPlayer: boolean;
  isFullWindow: boolean;
  isFullscreen?: boolean;
}): PlayerStageMode {
  if (input.isMiniPlayer) return 'mini-player';
  if (input.isFullWindow || input.isFullscreen) return 'full-window';
  return 'standard';
}

export function getFullWindowStageTransition(reducedMotion = false): StageMotionTransition {
  if (reducedMotion) {
    return { type: 'tween', duration: 0.08, ease: LAYOUT_SETTLE_EASE };
  }
  return FULL_WINDOW_STAGE_SPRING;
}

export interface StageModeShellMotionSpec {
  mode: PlayerStageMode;
  animate: {
    borderRadius: number;
    boxShadow: string;
  };
  transition: {
    layout: StageMotionTransition;
    borderRadius: StageMotionTransition;
    boxShadow: TweenTransitionSpec;
  };
}

/**
 * Coordinates spring-animated visual framing (layout FLIP, corner radius, and floating shadow)
 * for the persistent video stage across standard, full-window, and mini-player modes.
 */
export function getStageModeShellMotionSpec(
  mode: PlayerStageMode,
  reducedMotion = false
): StageModeShellMotionSpec {
  const isMini = mode === 'mini-player';
  const isFullWin = mode === 'full-window';

  const quickTween: TweenTransitionSpec = {
    type: 'tween',
    duration: 0.08,
    ease: LAYOUT_SETTLE_EASE,
  };

  return {
    mode,
    animate: {
      borderRadius: isMini ? 16 : 0,
      boxShadow: isMini
        ? '0 24px 56px rgba(0, 0, 0, 0.84), 0 0 0 1px rgba(56, 189, 248, 0.42)'
        : isFullWin
          ? '0 0 0 0 rgba(0, 0, 0, 0), 0 0 0 1px rgba(56, 189, 248, 0.14)'
          : '0 0 0 0 rgba(0, 0, 0, 0), 0 0 0 0px rgba(56, 189, 248, 0)',
    },
    transition: {
      layout: reducedMotion
        ? quickTween
        : isFullWin
          ? FULL_WINDOW_STAGE_SPRING
          : MINI_PLAYER_LAYOUT_SPRING,
      borderRadius: reducedMotion ? quickTween : MINI_PLAYER_BORDER_SPRING,
      boxShadow: {
        type: 'tween',
        duration: reducedMotion ? 0.08 : 0.24,
        ease: LAYOUT_SETTLE_EASE,
      },
    },
  };
}

/**
 * Returns the subtle initial spring scale impulse when crossing between standard and full-window
 * modes (`0.976 -> 1` on enter, `1.016 -> 1` on exit), or `1` when reduced motion is active.
 */
export function getFullWindowScaleImpulse(
  prevFullWindow: boolean,
  nextFullWindow: boolean,
  opts: { isIdle: boolean; isMiniPlayer: boolean; reducedMotion?: boolean }
): number {
  if (opts.reducedMotion || opts.isIdle || opts.isMiniPlayer || prevFullWindow === nextFullWindow) {
    return 1;
  }
  return nextFullWindow ? 0.976 : 1.016;
}

export interface IdleBackdropMotionSpec {
  initial: { opacity: number; scale: number; y: number };
  animate: { opacity: number; scale: number; y: number };
  exit: { opacity: number; scale: number; y: number };
  transition: {
    scale: StageMotionTransition;
    y: StageMotionTransition;
    opacity: TweenTransitionSpec;
  };
}

/**
 * Smooth two-layer depth motion for the Home / IdleStage surface when entering or exiting
 * floating mini-player mode so the background glides cleanly instead of popping away.
 */
export function getIdleBackdropMotionSpec(
  isMiniPlayer: boolean,
  reducedMotion = false
): IdleBackdropMotionSpec {
  if (reducedMotion) {
    const quickTween: TweenTransitionSpec = {
      type: 'tween',
      duration: 0.08,
      ease: LAYOUT_SETTLE_EASE,
    };
    return {
      initial: { opacity: 0, scale: 1, y: 0 },
      animate: { opacity: 1, scale: 1, y: 0 },
      exit: { opacity: 0, scale: 1, y: 0 },
      transition: {
        scale: quickTween,
        y: quickTween,
        opacity: quickTween,
      },
    };
  }

  return {
    initial: isMiniPlayer ? { opacity: 0, scale: 0.984, y: 8 } : { opacity: 1, scale: 1, y: 0 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.986, y: 6 },
    transition: {
      scale: IDLE_BACKDROP_SPRING,
      y: IDLE_BACKDROP_SPRING,
      opacity: { type: 'tween', duration: 0.2, ease: LAYOUT_SETTLE_EASE },
    },
  };
}

/**
 * Maps each floating mini-player dock corner to fixed viewport coordinates,
 * keeping top corners safely clear of the IdleStage top header bar.
 */
export function getMiniPlayerCornerClasses(corner: MiniPlayerCorner): string {
  switch (corner) {
    case 'bottom-left':
      return 'bottom-4 left-4';
    case 'top-right':
      return 'top-16 right-4';
    case 'top-left':
      return 'top-16 left-4';
    case 'bottom-right':
    default:
      return 'bottom-4 right-4';
  }
}

/**
 * Computes the exact resting viewport anchor (left, top) for a floating mini-player
 * corner, matching `bottom-4`/`left-4`/`right-4` (16px) and `top-16` (64px) CSS insets.
 */
export function computeMiniPlayerCornerAnchor(
  corner: MiniPlayerCorner,
  rectWidth: number,
  rectHeight: number,
  viewportWidth: number,
  viewportHeight: number
): { left: number; top: number } {
  const insetX = 16;
  const insetBottom = 16;
  const insetTop = 64;
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1280;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 720;
  const w = Number.isFinite(rectWidth) && rectWidth > 0 ? rectWidth : 360;
  const h = Number.isFinite(rectHeight) && rectHeight > 0 ? rectHeight : 203;

  const left = corner.endsWith('left') ? insetX : Math.max(insetX, safeW - insetX - w);
  const top = corner.startsWith('top') ? insetTop : Math.max(insetTop, safeH - insetBottom - h);
  return { left, top };
}

/**
 * Predicts the intended snap corner when releasing a dragged mini-player,
 * applying a short velocity lookahead so brisk flicks across the viewport feel natural.
 */
export function resolveMiniPlayerSnapCorner(input: {
  centerX: number;
  centerY: number;
  viewportWidth: number;
  viewportHeight: number;
  velocityX?: number;
  velocityY?: number;
}): MiniPlayerCorner {
  const safeW = Number.isFinite(input.viewportWidth) && input.viewportWidth > 0 ? input.viewportWidth : 1280;
  const safeH = Number.isFinite(input.viewportHeight) && input.viewportHeight > 0 ? input.viewportHeight : 720;
  const vx = Number.isFinite(input.velocityX) ? (input.velocityX as number) : 0;
  const vy = Number.isFinite(input.velocityY) ? (input.velocityY as number) : 0;

  // Short 120ms momentum projection, capped so extreme pointer spikes never overshoot unexpectedly
  const projectedX = input.centerX + Math.max(-260, Math.min(260, vx * 0.12));
  const projectedY = input.centerY + Math.max(-220, Math.min(220, vy * 0.12));

  const horizontal = projectedX < safeW / 2 ? 'left' : 'right';
  const vertical = projectedY < safeH / 2 ? 'top' : 'bottom';
  return `${vertical}-${horizontal}` as MiniPlayerCorner;
}

export function classifyActiveMenuSurface(activeMenu: ActiveMenuId): MenuSurfaceKind {
  // Picture tuning needs the same scale, framing and brightness as unobstructed playback.
  if (!activeMenu || activeMenu === 'video' || activeMenu === 'gototime') return 'none';
  if (activeMenu === 'settings' || activeMenu === 'shortcuts') return 'modal';
  if (activeMenu === 'episodes') return 'drawer-right';
  return 'popover-right';
}

/**
 * Computes the subtle spatial recession state of the video media plane when toggling
 * between active playback and menus/drawers/settings. Keeps transport hit targets rock-solid
 * while giving the video canvas refined depth, rounded framing, and spatial counterbalance.
 */
export function computePlayerStageLayout(
  activeMenu: ActiveMenuId,
  opts: {
    viewportWidth: number;
    isMiniPlayer: boolean;
    isIdle: boolean;
    reducedMotion?: boolean;
  }
): PlayerStageLayoutState {
  const surfaceKind = classifyActiveMenuSurface(activeMenu);
  if (surfaceKind === 'none' || opts.isMiniPlayer || opts.isIdle) {
    return {
      surfaceKind: 'none',
      isRecessed: false,
      scale: 1,
      translateX: 0,
      translateY: 0,
      borderRadiusPx: 0,
      dimOpacity: 0,
    };
  }

  if (opts.reducedMotion) {
    return {
      surfaceKind,
      isRecessed: true,
      scale: 1,
      translateX: 0,
      translateY: 0,
      borderRadiusPx: 0,
      dimOpacity: surfaceKind === 'modal' ? 0.14 : surfaceKind === 'drawer-right' ? 0.1 : 0.06,
    };
  }

  const isDesktop = Number.isFinite(opts.viewportWidth) ? opts.viewportWidth >= 768 : true;

  if (surfaceKind === 'modal') {
    return {
      surfaceKind,
      isRecessed: true,
      scale: 0.982,
      translateX: 0,
      translateY: -2,
      borderRadiusPx: 14,
      dimOpacity: 0.16,
    };
  }

  // Full-height Episodes drawer: balanced lateral counterbalance on desktop/iPad, gentle upward lift on mobile
  if (surfaceKind === 'drawer-right') {
    if (isDesktop) {
      return {
        surfaceKind,
        isRecessed: true,
        scale: 0.978,
        translateX: -24,
        translateY: 0,
        borderRadiusPx: 14,
        dimOpacity: 0.12,
      };
    }
    return {
      surfaceKind,
      isRecessed: true,
      scale: 0.982,
      translateX: 0,
      translateY: -8,
      borderRadiusPx: 14,
      dimOpacity: 0.13,
    };
  }

  // Anchored popover on desktop vs bottom sheet on narrow viewports
  if (isDesktop) {
    return {
      surfaceKind,
      isRecessed: true,
      scale: 0.992,
      translateX: -10,
      translateY: 0,
      borderRadiusPx: 10,
      dimOpacity: 0.07,
    };
  }

  return {
    surfaceKind,
    isRecessed: true,
    scale: 0.986,
    translateX: 0,
    translateY: -6,
    borderRadiusPx: 14,
    dimOpacity: 0.11,
  };
}

/**
 * Builds the CSS transform string for the player media plane (returns undefined in the
 * neutral resting state so normal playback incurs zero unnecessary containing layers).
 */
export function formatPlayerStageTransform(state: PlayerStageLayoutState): string | undefined {
  if (!state.isRecessed) return undefined;
  if (state.scale === 1 && state.translateX === 0 && state.translateY === 0) {
    return undefined;
  }
  return `translate3d(${state.translateX}px, ${state.translateY}px, 0) scale(${state.scale})`;
}

/**
 * Provides coordinated spring-in / crisp-out motion parameters for centered modals vs anchored popovers.
 * Spring physics drive entrance scale & travel while exit uses a brisk settle ease to feel snappy.
 */
export function getMenuSurfaceMotionSpec(
  modal: boolean,
  reducedMotion = false
): MenuSurfaceMotionSpec {
  const exitEase: TweenTransitionSpec = {
    type: 'tween',
    duration: reducedMotion ? 0.08 : modal ? 0.16 : 0.15,
    ease: [0.4, 0, 0.2, 1],
  };

  if (reducedMotion) {
    const quickTween: TweenTransitionSpec = {
      type: 'tween',
      duration: 0.08,
      ease: LAYOUT_SETTLE_EASE,
    };
    return {
      initial: { opacity: 0, y: 0, scale: 1 },
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 0, y: 0, scale: 1 },
      durationSec: 0.08,
      enterTransition: {
        y: quickTween,
        scale: quickTween,
        opacity: quickTween,
      },
      exitTransition: exitEase,
    };
  }

  if (modal) {
    return {
      initial: { opacity: 0, y: 12, scale: 0.964 },
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 0, y: 8, scale: 0.978 },
      durationSec: 0.22,
      enterTransition: {
        y: MODAL_SURFACE_SPRING,
        scale: MODAL_SURFACE_SPRING,
        opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
      },
      exitTransition: exitEase,
    };
  }
  return {
    initial: { opacity: 0, y: 14, scale: 0.978 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: 8, scale: 0.986 },
    durationSec: 0.2,
    enterTransition: {
      y: POPOVER_SURFACE_SPRING,
      scale: POPOVER_SURFACE_SPRING,
      opacity: { type: 'tween', duration: 0.15, ease: LAYOUT_SETTLE_EASE },
    },
    exitTransition: exitEase,
  };
}

export type OverlayPresentation = 'modal' | 'side-drawer' | 'side-menu' | 'bottom-sheet';

export interface OverlayAxisTransitionMap {
  x: StageMotionTransition;
  y: StageMotionTransition;
  scale: StageMotionTransition;
  opacity: TweenTransitionSpec;
}

export interface OverlayPresentationMotionSpec {
  presentation: OverlayPresentation;
  initial: { opacity: number; x: number | string; y: number | string; scale: number };
  animate: { opacity: number; x: number | string; y: number | string; scale: number };
  exit: { opacity: number; x: number | string; y: number | string; scale: number };
  enterTransition: OverlayAxisTransitionMap;
  exitTransition: OverlayAxisTransitionMap | TweenTransitionSpec;
}

/**
 * Resolves the adaptive surface presentation for OverlayShell across iPad, desktop, and mobile:
 * - Centered modals stay centered across viewports.
 * - Narrow viewports (< 768px) present non-modal panels as bottom sheets.
 * - iPad & desktop (>= 768px) present full-height drawers (`variant: 'drawer'`, e.g. Episodes Queue)
 *   as docked side drawers and secondary panels as right-edge side menus.
 */
export function resolveOverlayPresentation(opts: {
  modal: boolean;
  variant?: 'side-menu' | 'drawer';
  viewportWidth: number;
}): OverlayPresentation {
  if (opts.modal) return 'modal';
  const safeWidth = Number.isFinite(opts.viewportWidth) ? opts.viewportWidth : 1024;
  if (safeWidth < 768) return 'bottom-sheet';
  return opts.variant === 'drawer' ? 'side-drawer' : 'side-menu';
}

/**
 * Provides directional slide-in / slide-out entrance and exit motion parameters tailored to
 * each overlay presentation:
 * - `side-drawer` & `bottom-sheet` use calibrated spring physics on BOTH open and close
 *   (with solid spatial opacity so panels glide physically from/to the viewport edge instead
 *   of ghosting mid-air, and smooth velocity continuity on mid-flight interruptions).
 * - Compact `side-menu` and centered `modal` use spring entrance and brisk settle exits.
 * - Reduced motion collapses all spatial travel to a crisp 90ms opacity cross-fade.
 */
export function getOverlayPresentationMotionSpec(
  presentation: OverlayPresentation,
  align: 'left' | 'right' | 'center' = 'right',
  reducedMotion = false,
  exitVelocity = 0
): OverlayPresentationMotionSpec {
  if (reducedMotion) {
    const quickTween: TweenTransitionSpec = {
      type: 'tween',
      duration: 0.09,
      ease: LAYOUT_SETTLE_EASE,
    };
    return {
      presentation,
      initial: { opacity: 0, x: 0, y: 0, scale: 1 },
      animate: { opacity: 1, x: 0, y: 0, scale: 1 },
      exit: { opacity: 0, x: 0, y: 0, scale: 1 },
      enterTransition: {
        x: quickTween,
        y: quickTween,
        scale: quickTween,
        opacity: quickTween,
      },
      exitTransition: quickTween,
    };
  }

  if (presentation === 'side-drawer') {
    const offEdgeX = align === 'left' ? '-103%' : '103%';
    const exitSpring = getDrawerExitSpringWithVelocity(exitVelocity, false);
    return {
      presentation,
      initial: { opacity: 0.9, x: offEdgeX, y: 0, scale: 0.992 },
      animate: { opacity: 1, x: '0%', y: 0, scale: 1 },
      exit: { opacity: 0.84, x: offEdgeX, y: 0, scale: 0.992 },
      enterTransition: {
        x: DRAWER_SLIDE_SPRING,
        y: DRAWER_SLIDE_SPRING,
        scale: DRAWER_SCALE_SPRING,
        opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
      },
      exitTransition: {
        x: exitSpring,
        y: exitSpring,
        scale: DRAWER_SCALE_SPRING,
        opacity: { type: 'tween', duration: 0.18, ease: DRAWER_EXIT_EASE },
      },
    };
  }

  if (presentation === 'side-menu') {
    const dir = align === 'left' ? -1 : 1;
    return {
      presentation,
      initial: { opacity: 0, x: dir * 64, y: 0, scale: 0.986 },
      animate: { opacity: 1, x: 0, y: 0, scale: 1 },
      exit: { opacity: 0, x: dir * 52, y: 0, scale: 0.99 },
      enterTransition: {
        x: DRAWER_SLIDE_SPRING,
        y: DRAWER_SLIDE_SPRING,
        scale: DRAWER_SCALE_SPRING,
        opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
      },
      exitTransition: {
        type: 'tween',
        duration: 0.2,
        ease: DRAWER_EXIT_EASE,
      },
    };
  }

  if (presentation === 'bottom-sheet') {
    const exitSpring = getDrawerExitSpringWithVelocity(exitVelocity, false);
    return {
      presentation,
      initial: { opacity: 0.92, x: 0, y: '103%', scale: 1 },
      animate: { opacity: 1, x: 0, y: '0%', scale: 1 },
      exit: { opacity: 0.84, x: 0, y: '103%', scale: 1 },
      enterTransition: {
        x: DRAWER_SLIDE_SPRING,
        y: DRAWER_SLIDE_SPRING,
        scale: DRAWER_SCALE_SPRING,
        opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
      },
      exitTransition: {
        x: exitSpring,
        y: exitSpring,
        scale: DRAWER_SCALE_SPRING,
        opacity: { type: 'tween', duration: 0.18, ease: DRAWER_EXIT_EASE },
      },
    };
  }

  // Centered modal
  return {
    presentation: 'modal',
    initial: { opacity: 0, x: 0, y: 12, scale: 0.964 },
    animate: { opacity: 1, x: 0, y: 0, scale: 1 },
    exit: { opacity: 0, x: 0, y: 8, scale: 0.978 },
    enterTransition: {
      x: MODAL_SURFACE_SPRING,
      y: MODAL_SURFACE_SPRING,
      scale: MODAL_SURFACE_SPRING,
      opacity: { type: 'tween', duration: 0.16, ease: LAYOUT_SETTLE_EASE },
    },
    exitTransition: {
      type: 'tween',
      duration: 0.16,
      ease: [0.4, 0, 0.2, 1],
    },
  };
}

/**
 * Evaluates whether a touch swipe on a drawer/side-menu header or grabber handle should
 * dismiss the surface based on directional distance or flick velocity.
 */
export function shouldDismissDrawerOnSwipe(input: {
  presentation: OverlayPresentation;
  align?: 'left' | 'right' | 'center';
  offsetX: number;
  offsetY: number;
  velocityX?: number;
  velocityY?: number;
}): boolean {
  if (input.presentation === 'modal') return false;
  const ox = Number.isFinite(input.offsetX) ? input.offsetX : 0;
  const oy = Number.isFinite(input.offsetY) ? input.offsetY : 0;
  const vx = Number.isFinite(input.velocityX) ? (input.velocityX as number) : 0;
  const vy = Number.isFinite(input.velocityY) ? (input.velocityY as number) : 0;

  if (input.presentation === 'bottom-sheet') {
    return oy >= 80 || (oy >= 28 && vy >= 360);
  }

  const dir = input.align === 'left' ? -1 : 1;
  const signedOffset = ox * dir;
  const signedVelocity = vx * dir;
  return signedOffset >= 84 || (signedOffset >= 32 && signedVelocity >= 360);
}

/** Asymmetric cinema easing curves for transport bar & top HUD entrance vs exit. */
export const TRANSPORT_ENTER_EASE: readonly [number, number, number, number] = [0.16, 1, 0.3, 1];
export const TRANSPORT_EXIT_EASE: readonly [number, number, number, number] = [0.4, 0, 0.2, 1];

export interface ChromeBarMotionSpec {
  animate: {
    opacity: number;
    y: number;
    scale: number;
  };
  transition: {
    duration: number;
    ease: readonly [number, number, number, number];
  };
}

/**
 * Computes smooth slide-up entrance and gentle slide-down exit motion for the bottom TransportBar.
 * Uses GPU-composited transform + opacity only, and collapses travel under reduced motion.
 */
export function getTransportBarMotionSpec(
  visible: boolean,
  reducedMotion = false
): ChromeBarMotionSpec {
  if (reducedMotion) {
    return {
      animate: {
        opacity: visible ? 1 : 0,
        y: 0,
        scale: 1,
      },
      transition: {
        duration: 0.12,
        ease: visible ? TRANSPORT_ENTER_EASE : TRANSPORT_EXIT_EASE,
      },
    };
  }

  if (visible) {
    return {
      animate: { opacity: 1, y: 0, scale: 1 },
      transition: {
        duration: 0.28,
        ease: TRANSPORT_ENTER_EASE,
      },
    };
  }

  return {
    animate: { opacity: 0, y: 14, scale: 0.992 },
    transition: {
      duration: 0.22,
      ease: TRANSPORT_EXIT_EASE,
    },
  };
}

/**
 * Complementary top bar HUD motion synchronized with the bottom TransportBar's entrance/exit curves.
 */
export function getTopChromeMotionSpec(
  visible: boolean,
  reducedMotion = false
): ChromeBarMotionSpec {
  if (reducedMotion) {
    return {
      animate: {
        opacity: visible ? 1 : 0,
        y: 0,
        scale: 1,
      },
      transition: {
        duration: 0.12,
        ease: visible ? TRANSPORT_ENTER_EASE : TRANSPORT_EXIT_EASE,
      },
    };
  }

  if (visible) {
    return {
      animate: { opacity: 1, y: 0, scale: 1 },
      transition: {
        duration: 0.26,
        ease: TRANSPORT_ENTER_EASE,
      },
    };
  }

  return {
    animate: { opacity: 0, y: -10, scale: 1 },
    transition: {
      duration: 0.2,
      ease: TRANSPORT_EXIT_EASE,
    },
  };
}

export interface ControlsVisibilityInput {
  isLocked: boolean;
  isMiniPlayer: boolean;
  isPlaying: boolean;
  hasOpenOverlay: boolean;
  controlsVisible: boolean;
  isControlsHovered: boolean;
  isControlsFocused: boolean;
}

/**
 * Authoritative visibility rule for player chrome:
 * stays hidden while screen-locked or minimized, stays visible whenever paused, scrubbing,
 * inspecting menus, hovered by mouse, or focused by keyboard navigation.
 */
export function shouldKeepControlsVisible(input: ControlsVisibilityInput): boolean {
  if (input.isLocked || input.isMiniPlayer) return false;
  if (!input.isPlaying) return true;
  return (
    input.hasOpenOverlay ||
    input.controlsVisible ||
    input.isControlsHovered ||
    input.isControlsFocused
  );
}

export interface StageCursorHideInput {
  isIdle: boolean;
  isMiniPlayer: boolean;
  isLocked: boolean;
  isPlaying: boolean;
  effectiveControlsVisible: boolean;
  hasOpenOverlay: boolean;
  magnifierActive: boolean;
}

/**
 * Hides the stage pointer cursor strictly during active, unobstructed playback once chrome settles away.
 */
export function shouldHideStageCursor(input: StageCursorHideInput): boolean {
  if (input.isIdle || input.isMiniPlayer || input.isLocked) return false;
  if (!input.isPlaying) return false;
  if (input.effectiveControlsVisible || input.hasOpenOverlay || input.magnifierActive) return false;
  return true;
}

/**
 * Resolves the next selected index for WAI-ARIA horizontal tablists on ArrowLeft,
 * ArrowRight, Home, and End keys (wrapping cleanly at ends). Returns `null` for
 * unrelated keys or empty tab lists.
 */
export function resolveTablistNavigationIndex(
  currentIndex: number,
  totalCount: number,
  key: string
): number | null {
  if (!Number.isInteger(totalCount) || totalCount <= 0) return null;
  const safeCurrent = Math.max(0, Math.min(totalCount - 1, currentIndex));
  if (key === 'ArrowRight') {
    return (safeCurrent + 1) % totalCount;
  }
  if (key === 'ArrowLeft') {
    return (safeCurrent - 1 + totalCount) % totalCount;
  }
  if (key === 'Home') {
    return 0;
  }
  if (key === 'End') {
    return totalCount - 1;
  }
  return null;
}


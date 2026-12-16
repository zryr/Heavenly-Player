import type { EngineKind, GestureSettings } from '../types/player';
import { computeHoldBoostRate } from './playbackRateLogic';

export type ActiveGestureKind = 'none' | 'seek' | 'brightness' | 'volume' | 'hold-speed';

export interface GestureState {
  pointerId: number | null;
  startX: number;
  startY: number;
  stageWidth: number;
  stageHeight: number;
  stageLeft: number;
  lockedKind: ActiveGestureKind;
  holdCancelledByMotion: boolean;
  startValue: number; // start time (seek), brightness, volume, or pre-hold rate
  currentValue: number;
  previewSeekSec: number | null;
  seekDeltaSec: number;
  durationSec: number;
  holdActivatedY: number | null;
  engine: EngineKind;
  boostCapped: boolean;
  boostMaxRate: number;
}

export const GESTURE_DEADZONE_PX = 14;
export const HOLD_ACTIVATION_MS = 360;

export function createDefaultGestureSettings(): GestureSettings {
  return {
    leftBrightnessDrag: true,
    rightVolumeDrag: true,
    horizontalSeekDrag: true,
    holdToSpeed: true,
    holdSpeedDragUp: true,
  };
}

export function createIdleGestureState(): GestureState {
  return {
    pointerId: null,
    startX: 0,
    startY: 0,
    stageWidth: 1,
    stageHeight: 1,
    stageLeft: 0,
    lockedKind: 'none',
    holdCancelledByMotion: false,
    startValue: 0,
    currentValue: 0,
    previewSeekSec: null,
    seekDeltaSec: 0,
    durationSec: 0,
    holdActivatedY: null,
    engine: 'native',
    boostCapped: false,
    boostMaxRate: 5,
  };
}

export function startGestureSequence(params: {
  pointerId: number;
  clientX: number;
  clientY: number;
  stageLeft: number;
  stageWidth: number;
  stageHeight: number;
  currentTimeSec: number;
  durationSec: number;
  brightness: number;
  volume: number;
  playbackRate: number;
  engine: EngineKind;
}): GestureState {
  return {
    pointerId: params.pointerId,
    startX: params.clientX,
    startY: params.clientY,
    stageWidth: Math.max(1, params.stageWidth),
    stageHeight: Math.max(1, params.stageHeight),
    stageLeft: params.stageLeft,
    lockedKind: 'none',
    holdCancelledByMotion: false,
    startValue: params.playbackRate,
    currentValue: params.playbackRate,
    previewSeekSec: null,
    seekDeltaSec: 0,
    durationSec: Math.max(0, params.durationSec),
    holdActivatedY: null,
    engine: params.engine,
    boostCapped: false,
    boostMaxRate: params.engine === 'movi' ? 4 : 5,
  };
}

export function activateHoldSpeedGesture(
  state: GestureState,
  settings: GestureSettings,
  currentY: number,
  preHoldRate: number
): GestureState {
  if (
    state.pointerId === null ||
    state.lockedKind !== 'none' ||
    state.holdCancelledByMotion ||
    !settings.holdToSpeed
  ) {
    return state;
  }

  const boost = computeHoldBoostRate(0, state.engine, false);
  return {
    ...state,
    lockedKind: 'hold-speed',
    startValue: preHoldRate,
    currentValue: boost.rate,
    holdActivatedY: currentY,
    boostCapped: boost.capped,
    boostMaxRate: boost.maxRate,
  };
}

export interface GestureMoveContext {
  clientX: number;
  clientY: number;
  settings: GestureSettings;
  startBrightness: number;
  startVolume: number;
  startTimeSec: number;
  canControlVolume: boolean;
}

/**
 * Advances the pointer sequence state machine cleanly:
 * - Once movement exceeds `GESTURE_DEADZONE_PX`, cancels hold timer and locks to ONE gesture kind.
 * - Once hold-speed activates, owns upward drag motion up to engine cap without switching gestures.
 */
export function advanceGestureMove(
  state: GestureState,
  ctx: GestureMoveContext
): GestureState {
  if (state.pointerId === null) return state;

  const dx = ctx.clientX - state.startX;
  const dy = ctx.clientY - state.startY;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  // If hold-speed is already locked, it exclusively owns upward drag motion
  if (state.lockedKind === 'hold-speed') {
    const anchorY = state.holdActivatedY ?? state.startY;
    const upwardPx = Math.max(0, anchorY - ctx.clientY);
    const boost = computeHoldBoostRate(upwardPx, state.engine, ctx.settings.holdSpeedDragUp);
    return {
      ...state,
      currentValue: boost.rate,
      boostCapped: boost.capped,
      boostMaxRate: boost.maxRate,
    };
  }

  // Decide gesture lock if not locked yet
  let next = state;
  if (state.lockedKind === 'none') {
    if (absDx < GESTURE_DEADZONE_PX && absDy < GESTURE_DEADZONE_PX) {
      return state;
    }

    // Motion exceeded deadzone before hold fired -> cancel hold timer
    const isHorizontal = absDx >= absDy * 1.15;
    if (isHorizontal) {
      if (!ctx.settings.horizontalSeekDrag || state.durationSec <= 0) {
        return { ...state, holdCancelledByMotion: true };
      }
      next = {
        ...state,
        lockedKind: 'seek',
        holdCancelledByMotion: true,
        startValue: ctx.startTimeSec,
        currentValue: ctx.startTimeSec,
      };
    } else {
      const relX = (state.startX - state.stageLeft) / state.stageWidth;
      const isLeftHalf = relX < 0.5;
      if (isLeftHalf) {
        if (!ctx.settings.leftBrightnessDrag) {
          return { ...state, holdCancelledByMotion: true };
        }
        next = {
          ...state,
          lockedKind: 'brightness',
          holdCancelledByMotion: true,
          startValue: ctx.startBrightness,
          currentValue: ctx.startBrightness,
        };
      } else {
        if (!ctx.settings.rightVolumeDrag || !ctx.canControlVolume) {
          return { ...state, holdCancelledByMotion: true };
        }
        next = {
          ...state,
          lockedKind: 'volume',
          holdCancelledByMotion: true,
          startValue: ctx.startVolume,
          currentValue: ctx.startVolume,
        };
      }
    }
  }

  if (next.lockedKind === 'seek') {
    // Full stage width corresponds to up to 90s (or full duration for short clips)
    const spanSec = Math.min(90, Math.max(15, next.durationSec));
    const rawDelta = (dx / Math.max(160, next.stageWidth * 0.72)) * spanSec;
    const preview = Math.max(0, Math.min(next.durationSec, next.startValue + rawDelta));
    return {
      ...next,
      previewSeekSec: preview,
      seekDeltaSec: preview - next.startValue,
      currentValue: preview,
    };
  }

  if (next.lockedKind === 'brightness') {
    // Dragging up increases picture brightness (0.4 to 1.6)
    const delta = (-dy / Math.max(180, next.stageHeight * 0.55)) * 1.0;
    const val = Math.round(Math.max(0.4, Math.min(1.6, next.startValue + delta)) * 100) / 100;
    return {
      ...next,
      currentValue: val,
    };
  }

  if (next.lockedKind === 'volume') {
    // Dragging up increases app playback volume (0 to 1)
    const delta = (-dy / Math.max(180, next.stageHeight * 0.55)) * 1.0;
    const val = Math.round(Math.max(0, Math.min(1, next.startValue + delta)) * 100) / 100;
    return {
      ...next,
      currentValue: val,
    };
  }

  return next;
}

export interface GestureFinishResult {
  commitSeekSec: number | null;
  restoreRate: number | null;
  didGesture: boolean;
}

/**
 * Resolves pointer completion (`commit = true` on pointerup, `commit = false` on cancel/blur/source change).
 * Notice:
 * - Canceled seek never commits a seek!
 * - Hold-to-speed ALWAYS restores the pre-hold playback rate on both release and cancel!
 */
export function finishGestureSequence(
  state: GestureState,
  commit: boolean
): GestureFinishResult {
  if (state.lockedKind === 'seek') {
    return {
      commitSeekSec: commit ? state.previewSeekSec : null,
      restoreRate: null,
      didGesture: true,
    };
  }
  if (state.lockedKind === 'hold-speed') {
    return {
      commitSeekSec: null,
      restoreRate: state.startValue,
      didGesture: true,
    };
  }
  if (state.lockedKind === 'brightness' || state.lockedKind === 'volume') {
    return {
      commitSeekSec: null,
      restoreRate: null,
      didGesture: true,
    };
  }
  return {
    commitSeekSec: null,
    restoreRate: null,
    didGesture: false,
  };
}

/**
 * Returns true if an event target is an interactive UI element (slider, button, dialog, input)
 * where player surface gestures must never start.
 */
export function isGestureExcludedTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as HTMLElement;
  if (typeof el.closest !== 'function') return false;
  return Boolean(
    el.closest(
      'button, input, select, textarea, a, [role="dialog"], [role="slider"], [role="switch"], [data-no-gesture="true"]'
    )
  );
}

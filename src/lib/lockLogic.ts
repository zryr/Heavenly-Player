export type ScreenLockPhase = 'unlocked' | 'locked' | 'confirm-unlock';

export interface ScreenLockState {
  phase: ScreenLockPhase;
  confirmExpiresAt: number | null;
}

export const UNLOCK_CONFIRM_WINDOW_MS = 2600;

export function createUnlockedState(): ScreenLockState {
  return { phase: 'unlocked', confirmExpiresAt: null };
}

export function lockScreen(): ScreenLockState {
  return { phase: 'locked', confirmExpiresAt: null };
}

/**
 * Handles a tap or keyboard activation on the Lock control while locked:
 * - First activation transitions `locked` -> `confirm-unlock` with an expiry timestamp.
 * - Second activation before expiry unlocks cleanly.
 * - Activation after expiry starts a fresh `confirm-unlock` window without unlocking.
 */
export function activateLockControl(
  state: ScreenLockState,
  nowMs: number,
  windowMs = UNLOCK_CONFIRM_WINDOW_MS
): { nextState: ScreenLockState; unlocked: boolean } {
  if (state.phase === 'unlocked') {
    return { nextState: lockScreen(), unlocked: false };
  }

  if (
    state.phase === 'confirm-unlock' &&
    state.confirmExpiresAt !== null &&
    nowMs <= state.confirmExpiresAt
  ) {
    return { nextState: createUnlockedState(), unlocked: true };
  }

  return {
    nextState: {
      phase: 'confirm-unlock',
      confirmExpiresAt: nowMs + windowMs,
    },
    unlocked: false,
  };
}

/**
 * Expires an unconfirmed first tap back to `locked` without unlocking.
 */
export function expireUnlockConfirmation(
  state: ScreenLockState,
  nowMs: number
): ScreenLockState {
  if (
    state.phase === 'confirm-unlock' &&
    state.confirmExpiresAt !== null &&
    nowMs >= state.confirmExpiresAt
  ) {
    return lockScreen();
  }
  return state;
}

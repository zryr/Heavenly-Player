import React from 'react';
import { Lock, LockOpen } from 'lucide-react';
import type { ScreenLockState } from '../lib/lockLogic';

interface ScreenLockOverlayProps {
  lockState: ScreenLockState;
  /** Visible while unlocked only when player chrome is visible; always accessible on tap when locked. */
  controlsVisible: boolean;
  onActivateLock: () => void;
  onLockedStageTap: () => void;
}

/**
 * Right-side accessible Screen Lock / Two-Tap Unlock control:
 * - While locked, intercepts all underlying stage taps/gestures so accidental touches cannot seek,
 *   pause, drag volume/brightness, or open menus.
 * - First tap on the right-side Lock button shows "Tap again to unlock" with an expiring window.
 * - Second tap (or keyboard Enter/Space activation) within the window unlocks cleanly.
 */
export const ScreenLockOverlay: React.FC<ScreenLockOverlayProps> = ({
  lockState,
  controlsVisible,
  onActivateLock,
  onLockedStageTap,
}) => {
  const isLocked = lockState.phase !== 'unlocked';
  const isConfirming = lockState.phase === 'confirm-unlock';

  return (
    <>
      {/* Full-stage shield when locked: blocks accidental drags, taps, and underlying controls */}
      {isLocked && (
        <div
          data-testid="screen-lock-shield"
          data-no-gesture="true"
          onPointerDown={(e) => {
            e.stopPropagation();
            onLockedStageTap();
          }}
          onClick={(e) => {
            e.stopPropagation();
          }}
          className="absolute inset-0 z-35 touch-none bg-transparent"
          aria-hidden="true"
        />
      )}

      {/* Right-side accessible Lock / Unlock button (>=44px touch target) */}
      <div
        data-no-gesture="true"
        className={`absolute right-4 top-1/2 -translate-y-1/2 z-40 flex items-center gap-2 pr-safe transition-opacity duration-200 ${
          isLocked || controlsVisible
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        {isConfirming && (
          <div
            role="status"
            data-testid="unlock-confirm-prompt"
            className="rounded-lg bg-[#0F172A]/95 border border-[#38BDF8]/45 px-3 py-2 text-xs font-medium text-[#BAE6FD] shadow-xl whitespace-nowrap"
          >
            Tap again to unlock
          </div>
        )}

        <button
          type="button"
          data-testid="screen-lock-button"
          data-lock-phase={lockState.phase}
          onClick={(e) => {
            e.stopPropagation();
            onActivateLock();
          }}
          aria-label={
            !isLocked
              ? 'Lock player controls'
              : isConfirming
                ? 'Tap again to unlock player controls'
                : 'Player controls locked. Activate twice to unlock'
          }
          aria-pressed={isLocked}
          className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border transition-all shadow-lg backdrop-blur-md ${
            isConfirming
              ? 'bg-gradient-to-r from-[#38BDF8] to-[#60A5FA] text-[#030712] border-[#BAE6FD]'
              : isLocked
                ? 'bg-[#0F172A]/92 text-[#38BDF8] border-[#38BDF8]/50 hover:bg-[#1E293B]'
                : 'bg-[#0F172A]/72 text-[#CBD5E1] border-[rgba(186,230,253,0.16)] hover:text-[#BAE6FD] hover:bg-[#1E293B]/90'
          }`}
        >
          {isLocked ? <Lock className="w-5 h-5" /> : <LockOpen className="w-5 h-5" />}
        </button>
      </div>
    </>
  );
};

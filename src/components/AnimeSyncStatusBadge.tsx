import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { AnimeSyncBadgeState } from '../lib/animeTracker';

interface AnimeSyncStatusBadgeProps {
  state: AnimeSyncBadgeState;
  onClick: () => void;
}

/**
 * Compact, interactive quick-glance AniList & MyAnimeList sync status button displayed
 * right next to the anime title in the player top chrome bar. Always pairs semantic color
 * with an explicit icon and text label, and opens the Anime Tracking side menu on click.
 */
export const AnimeSyncStatusBadge: React.FC<AnimeSyncStatusBadgeProps> = ({
  state,
  onClick,
}) => {
  if (!state.visible) return null;

  const toneClass = (() => {
    switch (state.overallState) {
      case 'syncing':
        return 'bg-sky-500/18 border-sky-400/45 text-sky-200 hover:bg-sky-500/26';
      case 'synced':
        return 'bg-emerald-500/16 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/24';
      case 'partial':
        return 'bg-amber-500/16 border-amber-400/45 text-amber-200 hover:bg-amber-500/24';
      case 'error':
        return 'bg-rose-500/18 border-rose-400/45 text-rose-200 hover:bg-rose-500/26';
      case 'ready':
        return 'bg-sky-500/14 border-sky-400/35 text-[#BAE6FD] hover:bg-sky-500/22';
      case 'local':
        return 'bg-[#1E293B]/82 border-[rgba(186,230,253,0.18)] text-[#CBD5E1] hover:bg-[#283548] hover:text-[#F8FAFC]';
      case 'off':
      default:
        return 'bg-[#0F172A]/85 border-[rgba(186,230,253,0.2)] text-[#CBD5E1] hover:bg-[#1E293B]/92 hover:text-[#F8FAFC]';
    }
  })();

  const icon = (() => {
    switch (state.overallState) {
      case 'syncing':
        return <Loader2 className="w-3 h-3 text-sky-300 animate-spin shrink-0" />;
      case 'synced':
        return <CheckCircle2 className="w-3 h-3 text-emerald-300 shrink-0" />;
      case 'partial':
        return <AlertTriangle className="w-3 h-3 text-amber-300 shrink-0" />;
      case 'error':
        return <AlertTriangle className="w-3 h-3 text-rose-300 shrink-0" />;
      case 'ready':
        return <RefreshCw className="w-3 h-3 text-sky-300 shrink-0" />;
      case 'local':
      case 'off':
      default:
        return <CloudOff className="w-3 h-3 text-[#94A3B8] shrink-0" />;
    }
  })();

  const compactDisplay =
    state.overallState === 'off'
      ? state.shortLabel
      : state.providersLabel
        ? `${state.providersLabel} · ${state.shortLabel}`
        : state.shortLabel;

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="player-anime-sync-badge"
      data-sync-state={state.overallState}
      title={state.tooltip}
      aria-label={`Anime sync status: ${state.tooltip}. Click to open Anime Tracking.`}
      className={`min-h-[26px] px-2 py-0.5 rounded-md border text-[11px] font-medium leading-none inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] ${toneClass}`}
    >
      {icon}
      <span className="hidden sm:inline">{compactDisplay}</span>
      <span className="sm:hidden">{state.shortLabel}</span>
    </button>
  );
};

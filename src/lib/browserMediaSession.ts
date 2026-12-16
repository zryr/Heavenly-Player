export interface BrowserMediaMetadataInput {
  displayName: string;
  cleanedTitle?: string | null;
  episodeBadge?: string | null;
  schoolModeEnabled: boolean;
  artworkDataUrl?: string | null;
}

export interface SanitizedBrowserMediaMetadata {
  title: string;
  artist: string;
  album: string;
  artworkSrc: string | null;
}

export interface BrowserMediaPositionInput {
  durationSec: number;
  positionSec: number;
  playbackRate: number;
}

export interface SafeMediaPositionState {
  duration: number;
  position: number;
  playbackRate: number;
}

export interface BrowserMediaSessionHandlers {
  onPlay: () => void;
  onPause: () => void;
  onSeekBackward: (offsetSec: number) => void;
  onSeekForward: (offsetSec: number) => void;
  onSeekTo: (timeSec: number) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
}

/**
 * Produces clean OS media-control metadata while honoring School Mode privacy:
 * when School Mode is active, returns `null` so episode names and frames never
 * leak onto lock screens or OS media flyouts.
 */
export function buildBrowserMediaMetadata(
  input: BrowserMediaMetadataInput
): SanitizedBrowserMediaMetadata | null {
  if (input.schoolModeEnabled) return null;

  const baseTitle = (input.cleanedTitle || input.displayName || '').trim();
  if (!baseTitle) return null;

  const badge = input.episodeBadge?.trim();
  const title = badge && !baseTitle.includes(badge) ? `${baseTitle} · ${badge}` : baseTitle;

  const artworkSrc =
    input.artworkDataUrl && input.artworkDataUrl.startsWith('data:image/')
      ? input.artworkDataUrl
      : null;

  return {
    title,
    artist: 'Heavenly Player',
    album: badge ? baseTitle : 'Local Media',
    artworkSrc,
  };
}

/**
 * Computes a spec-compliant MediaPositionState payload.
 * Browsers throw TypeError if `position > duration`, `duration <= 0`, or `playbackRate <= 0`.
 */
export function buildSafeMediaPositionState(
  input: BrowserMediaPositionInput
): SafeMediaPositionState | null {
  const { durationSec, positionSec, playbackRate } = input;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return null;
  const safePosition = Number.isFinite(positionSec)
    ? Math.max(0, Math.min(durationSec, positionSec))
    : 0;
  const safeRate =
    Number.isFinite(playbackRate) && playbackRate > 0 ? Math.min(16, playbackRate) : 1;

  return {
    duration: durationSec,
    position: safePosition,
    playbackRate: safeRate,
  };
}

/**
 * Syncs MediaSession metadata and playback state safely across browsers.
 */
export function syncNavigatorMediaSessionMetadata(
  meta: SanitizedBrowserMediaMetadata | null,
  playbackState: 'none' | 'paused' | 'playing'
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  try {
    ms.playbackState = playbackState;
    if (!meta || typeof MediaMetadata === 'undefined') {
      ms.metadata = null;
      return;
    }
    ms.metadata = new MediaMetadata({
      title: meta.title,
      artist: meta.artist,
      album: meta.album,
      artwork: meta.artworkSrc
        ? [{ src: meta.artworkSrc, sizes: '320x180', type: 'image/jpeg' }]
        : [],
    });
  } catch {
    // Ignore restricted/unsupported browser MediaSession implementations
  }
}

/**
 * Syncs MediaSession position state safely.
 */
export function syncNavigatorMediaPositionState(
  state: SafeMediaPositionState | null
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  if (typeof ms.setPositionState !== 'function') return;
  try {
    if (!state) {
      ms.setPositionState();
      return;
    }
    ms.setPositionState(state);
  } catch {
    // Ignore browser validation errors on live/indeterminate streams
  }
}

/**
 * Registers hardware media key & OS lock-screen handlers and returns a cleanup callback.
 */
export function bindNavigatorMediaSessionHandlers(
  handlers: BrowserMediaSessionHandlers
): () => void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return () => {};
  }
  const ms = navigator.mediaSession;

  const safeSet = (
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null
  ) => {
    try {
      ms.setActionHandler(action, handler);
    } catch {
      // Action not supported by this browser
    }
  };

  safeSet('play', () => handlers.onPlay());
  safeSet('pause', () => handlers.onPause());
  safeSet('seekbackward', (details) => {
    const offset =
      typeof details?.seekOffset === 'number' && details.seekOffset > 0
        ? details.seekOffset
        : 10;
    handlers.onSeekBackward(offset);
  });
  safeSet('seekforward', (details) => {
    const offset =
      typeof details?.seekOffset === 'number' && details.seekOffset > 0
        ? details.seekOffset
        : 10;
    handlers.onSeekForward(offset);
  });
  safeSet('seekto', (details) => {
    if (typeof details?.seekTime === 'number' && Number.isFinite(details.seekTime)) {
      handlers.onSeekTo(Math.max(0, details.seekTime));
    }
  });
  safeSet('previoustrack', handlers.onPrevEpisode ? () => handlers.onPrevEpisode?.() : null);
  safeSet('nexttrack', handlers.onNextEpisode ? () => handlers.onNextEpisode?.() : null);

  return () => {
    safeSet('play', null);
    safeSet('pause', null);
    safeSet('seekbackward', null);
    safeSet('seekforward', null);
    safeSet('seekto', null);
    safeSet('previoustrack', null);
    safeSet('nexttrack', null);
  };
}

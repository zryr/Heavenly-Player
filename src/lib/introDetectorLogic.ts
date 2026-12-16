import type { AutoSkipSuggestion } from '../types/player';

export const AUTO_SKIP_DELTA_SEC = 90;
export const INTRO_DETECTION_MAX_WINDOW_SEC = 300; // Scan opening window (first 5 minutes)
export const AUTO_SKIP_SUGGESTION_VISIBLE_SEC = 18; // Keep opt-in prompt visible for 18s after transition

export interface FrameAudioSample {
  timeSec: number;
  durationSec: number;
  meanLuma: number; // 0..255 average pixel luminance of sampled video frame
  audioRms: number | null; // 0..1 normalized RMS from AnalyserNode (null if audio unavailable)
}

export interface IntroDetectorState {
  prevLuma: number | null;
  prevAudioRms: number | null;
  wasDarkFrame: boolean;
  wasAudioDrop: boolean;
  darkStartSec: number | null;
  audioDropStartSec: number | null;
  lastTriggerSec: number | null;
  dismissed: boolean;
  activeSuggestion: AutoSkipSuggestion | null;
}

export function createIntroDetectorState(): IntroDetectorState {
  return {
    prevLuma: null,
    prevAudioRms: null,
    wasDarkFrame: false,
    wasAudioDrop: false,
    darkStartSec: null,
    audioDropStartSec: null,
    lastTriggerSec: null,
    dismissed: false,
    activeSuggestion: null,
  };
}

/**
 * Computes average perceptual luminance (0..255) from RGBA ImageData pixels.
 */
export function computeMeanFrameLuma(rgba: Uint8ClampedArray): number {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    sum += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
  }
  return sum / pixelCount;
}

/**
 * Computes normalized RMS audio energy (0..1) from Web Audio time-domain byte samples (128 = silence).
 */
export function computeTimeDomainRms(timeDomainBytes: Uint8Array): number {
  if (timeDomainBytes.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < timeDomainBytes.length; i++) {
    const centered = (timeDomainBytes[i] - 128) / 128;
    sumSq += centered * centered;
  }
  return Math.sqrt(sumSq / timeDomainBytes.length);
}

/**
 * Feeds one frame luminance + audio RMS sample into the opening-transition detector.
 *
 * Detects:
 * 1. Sudden black/dark frame transition: frame drops sharply into black (meanLuma <= 18) from a lit scene
 *    or emerges from a brief black frame into a bright opening scene (delta >= 28).
 * 2. Sudden audio volume drop: audio RMS drops sharply into near-silence (<= 0.015) from active audio (>= 0.055)
 *    or recovers sharply out of a silence gap into opening music.
 *
 * When detected inside the opening window (0s..300s) and there is room to skip ahead,
 * emits an opt-in +90s Skip Intro suggestion (clamped safely before end-of-file).
 */
export function evaluateIntroTransitionSample(
  state: IntroDetectorState,
  sample: FrameAudioSample
): IntroDetectorState {
  const { timeSec, durationSec, meanLuma, audioRms } = sample;

  // Expire active suggestion after visibility window or if viewer seeked past it
  let activeSuggestion = state.activeSuggestion;
  if (
    activeSuggestion &&
    (timeSec < activeSuggestion.detectedAtSec - 2 ||
      timeSec > activeSuggestion.detectedAtSec + AUTO_SKIP_SUGGESTION_VISIBLE_SEC ||
      timeSec >= activeSuggestion.targetSec - 1)
  ) {
    activeSuggestion = null;
  }

  // Only scan inside opening window; skip if user already dismissed for this session or clip is too short
  if (
    state.dismissed ||
    !Number.isFinite(durationSec) ||
    durationSec < 12 ||
    timeSec < 0.4 ||
    timeSec > INTRO_DETECTION_MAX_WINDOW_SEC ||
    timeSec >= durationSec - 4
  ) {
    return {
      ...state,
      prevLuma: meanLuma,
      prevAudioRms: audioRms,
      activeSuggestion,
    };
  }

  // Prevent rapid re-triggering within 25s of a previous trigger
  const inCooldown =
    state.lastTriggerSec !== null && Math.abs(timeSec - state.lastTriggerSec) < 25;

  const isDarkNow = meanLuma <= 18;
  const darkDropDetected =
    state.prevLuma !== null && state.prevLuma >= 42 && isDarkNow && state.prevLuma - meanLuma >= 28;
  const darkRiseDetected =
    state.wasDarkFrame && !isDarkNow && meanLuma >= 44 && (state.prevLuma ?? 0) <= 18;

  const isSilentNow = audioRms !== null && audioRms <= 0.015;
  const audioDropDetected =
    audioRms !== null &&
    state.prevAudioRms !== null &&
    state.prevAudioRms >= 0.055 &&
    isSilentNow &&
    state.prevAudioRms - audioRms >= 0.04;
  const audioRiseDetected =
    audioRms !== null &&
    state.wasAudioDrop &&
    audioRms >= 0.065 &&
    (state.prevAudioRms ?? 0) <= 0.018;

  const blackTransition = darkDropDetected || darkRiseDetected;
  const audioTransition = audioDropDetected || audioRiseDetected;

  let nextSuggestion = activeSuggestion;
  let lastTriggerSec = state.lastTriggerSec;

  if (!inCooldown && (blackTransition || audioTransition)) {
    const targetSec = Math.min(Math.max(0, durationSec - 2), timeSec + AUTO_SKIP_DELTA_SEC);
    const actualDelta = Math.round(targetSec - timeSec);
    if (actualDelta >= 5) {
      const reason: AutoSkipSuggestion['reason'] =
        blackTransition && audioTransition
          ? 'combined'
          : blackTransition
            ? 'black-frame'
            : 'audio-drop';
      const reasonLabel =
        reason === 'combined'
          ? 'Black frame & audio drop'
          : reason === 'black-frame'
            ? 'Black-frame transition'
            : 'Audio drop transition';

      nextSuggestion = {
        detectedAtSec: timeSec,
        targetSec,
        skipDeltaSec: actualDelta,
        reason,
        reasonLabel,
      };
      lastTriggerSec = timeSec;
    }
  }

  return {
    prevLuma: meanLuma,
    prevAudioRms: audioRms,
    wasDarkFrame: isDarkNow,
    wasAudioDrop: isSilentNow,
    darkStartSec: isDarkNow ? (state.darkStartSec ?? timeSec) : null,
    audioDropStartSec: isSilentNow ? (state.audioDropStartSec ?? timeSec) : null,
    lastTriggerSec,
    dismissed: state.dismissed,
    activeSuggestion: nextSuggestion,
  };
}

export function dismissIntroSuggestion(state: IntroDetectorState): IntroDetectorState {
  return {
    ...state,
    dismissed: true,
    activeSuggestion: null,
  };
}

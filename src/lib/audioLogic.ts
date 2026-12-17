import type {
  AudioEqSettings,
  AudioLoudnessMode,
  SpeechBoost,
  EqPresetId,
  MediaAudioTrack,
} from '../types/player';

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 12000] as const;
export const EQ_LABELS = ['60 Hz', '230 Hz', '910 Hz', '3.6 kHz', '12 kHz'] as const;
export const VOLUME_BOOST_MIN_PCT = 100;
export const VOLUME_BOOST_MAX_PCT = 200;
export const VOLUME_BOOST_PRESETS = [100, 125, 150, 200] as const;

export interface LoudnessCompressorPreset {
  id: AudioLoudnessMode;
  label: string;
  shortLabel: string;
  description: string;
  makeupGainDb: number;
  thresholdDb: number;
  kneeDb: number;
  ratio: number;
  attackSec: number;
  releaseSec: number;
}

export const LOUDNESS_MODE_PRESETS: Record<AudioLoudnessMode, LoudnessCompressorPreset> = {
  off: {
    id: 'off',
    label: 'Off',
    shortLabel: 'Off',
    description: 'Full original dynamic range',
    makeupGainDb: 0,
    thresholdDb: -1,
    kneeDb: 4,
    ratio: 1,
    attackSec: 0.005,
    releaseSec: 0.12,
  },
  leveler: {
    id: 'leveler', label: 'Volume normalization', shortLabel: 'Leveler',
    description: 'Gradually evens out loud and quiet scenes. Silence stays quiet.',
    makeupGainDb: 0, thresholdDb: -9, kneeDb: 6, ratio: 4, attackSec: 0.005, releaseSec: 0.35,
  },
  drc: {
    id: 'drc', label: 'Moderate compression', shortLabel: 'DRC',
    description: 'Softens sudden peaks while keeping some impact.',
    makeupGainDb: 0, thresholdDb: -15, kneeDb: 10, ratio: 3, attackSec: 0.007, releaseSec: 0.24,
  },
  strong: {
    id: 'strong', label: 'Strong compression', shortLabel: 'DRC+',
    description: 'Faster, stronger peak control for action scenes. Uses Web Audio compression.',
    makeupGainDb: 0, thresholdDb: -18, kneeDb: 8, ratio: 7, attackSec: 0.003, releaseSec: 0.3,
  },
  voice: {
    id: 'voice', label: 'Speech compression', shortLabel: 'DRC Voice',
    description: 'Tames bass and brings speech forward with focused compression.',
    makeupGainDb: 1, thresholdDb: -22, kneeDb: 14, ratio: 4, attackSec: 0.005, releaseSec: 0.25,
  },
  dialogue: {
    id: 'dialogue',
    label: 'Dialogue Boost',
    shortLabel: 'Dialogue',
    description: 'Gently lifts quiet voices while keeping scenes natural',
    makeupGainDb: 2.5,
    thresholdDb: -20,
    kneeDb: 18,
    ratio: 3,
    attackSec: 0.008,
    releaseSec: 0.22,
  },
  night: {
    id: 'night',
    label: 'Night Mode',
    shortLabel: 'Night',
    description: 'Tames loud explosions and lifts whispers for late-night viewing',
    makeupGainDb: 4.5,
    thresholdDb: -28,
    kneeDb: 16,
    ratio: 8,
    attackSec: 0.004,
    releaseSec: 0.25,
  },
};

export interface MasterAudioBusParams {
  preGainLinear: number;
  postBoostGainLinear: number;
  boostPct: number;
  loudnessMode: AudioLoudnessMode;
  limiterOnly: boolean;
  compressorActive: boolean;
  compressor: {
    thresholdDb: number;
    kneeDb: number;
    ratio: number;
    attackSec: number;
    releaseSec: number;
  };
}

export function clampVolumeBoostPct(value: number): number {
  if (!Number.isFinite(value)) return VOLUME_BOOST_MIN_PCT;
  return Math.max(
    VOLUME_BOOST_MIN_PCT,
    Math.min(VOLUME_BOOST_MAX_PCT, Math.round(value))
  );
}

export function normalizeLoudnessMode(value: unknown): AudioLoudnessMode {
  return typeof value === 'string' && Object.hasOwn(LOUDNESS_MODE_PRESETS, value)
    ? value as AudioLoudnessMode : 'off';
}

export function normalizeSpeechBoost(v: unknown): SpeechBoost {
  return v === 'light' || v === 'clear' || v === 'strong' ? v : 'off';
}

export function speechBands(eq: AudioEqSettings, boost: SpeechBoost, mode: AudioLoudnessMode): AudioEqSettings {
  const strength = { off: 0, light: 0.4, clear: 0.7, strong: 1 }[boost];
  if (!strength && mode !== 'voice') return eq;
  const shape = [-5, -2, 1.5, 4, 0];
  const voice = mode === 'voice' ? [-4, -1, 1, 1.5, 0] : [0, 0, 0, 0, 0];
  const bands = eq.bands.map((db, i) => Math.min(12, Math.max(-12,
    (eq.bypass ? 0 : db) + shape[i] * strength + voice[i]))) as AudioEqSettings['bands'];
  return { ...eq, bypass: false, bands };
}

// Gated short-window RMS leveling. Smooth the gain in the audio graph, never boost silence.
export function levelerGain(rms: number, volume: number): number {
  if (!Number.isFinite(rms) || !Number.isFinite(volume) || volume <= 0) return 1;
  const level = rms / volume;
  if (level < 0.006) return 1;
  return Math.max(0.4, Math.min(1.8, 0.115 / level));
}

export const EQ_PRESETS: Record<
  Exclude<EqPresetId, 'custom'>,
  { label: string; description: string; bands: [number, number, number, number, number] }
> = {
  flat: {
    label: 'Flat',
    description: 'Neutral reference response',
    bands: [0, 0, 0, 0, 0],
  },
  dialogue: {
    label: 'Dialogue',
    description: 'Lifts speech clarity and softens low rumble',
    bands: [-3, -1, 3.5, 4, 1],
  },
  'bass-cut': {
    label: 'Bass Cut',
    description: 'Reduces heavy sub-bass for headphones and late viewing',
    bands: [-8, -4, 0, 0.5, 0],
  },
  cinema: {
    label: 'Cinema',
    description: 'Warm low end with crisp highs for film soundtracks',
    bands: [4, 1.5, -1, 2, 3.5],
  },
  'late-night': {
    label: 'Late Night',
    description: 'Tames loud explosions while keeping voices clear',
    bands: [-6, -2, 3, 2.5, -2],
  },
};

export function createDefaultEqSettings(): AudioEqSettings {
  return {
    bypass: false,
    preset: 'flat',
    bands: [0, 0, 0, 0, 0],
  };
}

/**
 * Computes conservative headroom pre-gain (linear multiplier <= 1.0) so boosted EQ
 * bands never clip the master bus.
 */
export function computeEqHeadroomGain(eq: AudioEqSettings): number {
  if (eq.bypass) return 1.0;
  const maxBoostDb = Math.max(0, ...eq.bands);
  if (maxBoostDb <= 0) return 1.0;
  // Attenuate by 65% of max boost (up to -7dB) for clean headroom without sounding quiet
  const attenuationDb = -Math.min(7, maxBoostDb * 0.65);
  return Math.pow(10, attenuationDb / 20);
}

/**
 * Computes the complete master bus parameters for EQ headroom, software volume boost (100-200%),
 * and dynamic range compression / transparent anti-clipping brickwall limiter.
 */
export function computeMasterAudioBusParams(
  eq: AudioEqSettings,
  rawBoostPct: number,
  rawLoudnessMode: AudioLoudnessMode
): MasterAudioBusParams {
  const boostPct = clampVolumeBoostPct(rawBoostPct);
  const loudnessMode = normalizeLoudnessMode(rawLoudnessMode);
  const preset = LOUDNESS_MODE_PRESETS[loudnessMode];
  const preGainLinear = computeEqHeadroomGain(eq);

  const boostLinear = boostPct / 100;
  const makeupLinear = Math.pow(10, preset.makeupGainDb / 20);
  // Cap combined gain at 2.6x (~+8.3dB) feeding into the limiter/compressor for clean output
  const postBoostGainLinear = Math.min(2.6, boostLinear * makeupLinear);

  if (loudnessMode !== 'off') {
    return {
      preGainLinear,
      postBoostGainLinear,
      boostPct,
      loudnessMode,
      limiterOnly: false,
      compressorActive: true,
      compressor: {
        thresholdDb: preset.thresholdDb,
        kneeDb: preset.kneeDb,
        ratio: preset.ratio,
        attackSec: preset.attackSec,
        releaseSec: preset.releaseSec,
      },
    };
  }

  // When loudness compression is off but Volume Boost > 100%, engage a transparent -1.5 dB
  // brickwall limiter so quiet dialogue gets boosted without harsh digital peak clipping.
  if (boostPct > 100) {
    return {
      preGainLinear,
      postBoostGainLinear,
      boostPct,
      loudnessMode,
      limiterOnly: true,
      compressorActive: true,
      compressor: {
        thresholdDb: -1.5,
        kneeDb: 3,
        ratio: 16,
        attackSec: 0.002,
        releaseSec: 0.08,
      },
    };
  }

  return {
    preGainLinear,
    postBoostGainLinear: 1.0,
    boostPct: 100,
    loudnessMode: 'off',
    limiterOnly: false,
    compressorActive: false,
    compressor: {
      thresholdDb: 0,
      kneeDb: 0,
      ratio: 1,
      attackSec: 0.003,
      releaseSec: 0.1,
    },
  };
}

/**
 * Formats the combined volume percentage reflecting both base volume (0..1) and software boost (100..200%).
 */
export function formatEffectiveVolumeLabel(
  volume: number,
  boostPct: number,
  muted: boolean
): string {
  if (muted) return 'Muted';
  const safeVol = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1;
  const safeBoost = clampVolumeBoostPct(boostPct);
  const effectivePct = Math.round(safeVol * safeBoost);
  return `${effectivePct}%`;
}

/**
 * Selects the best audio track matching the user's preferred language without
 * accidentally picking a commentary or audio-description track over main audio.
 */
export function pickPreferredAudioTrack(
  tracks: MediaAudioTrack[],
  preferredLanguage: string | null
): MediaAudioTrack | null {
  if (tracks.length === 0) return null;

  const scoreTrack = (track: MediaAudioTrack, targetLang: string | null): number => {
    let score = 0;
    const isSecondaryRole = track.role === 'commentary' || track.role === 'descriptive';

    if (targetLang && track.language === targetLang) {
      score += isSecondaryRole ? 10 : 100;
    }

    if (!isSecondaryRole) {
      score += 40;
    } else {
      score -= 35;
    }

    // Prefer main/dub tracks with more channels when tied
    if (track.role === 'main') score += 8;
    if (track.role === 'dub') score += 6;
    if (track.channels >= 2) score += 2;

    return score;
  };

  if (preferredLanguage) {
    const nonCommentaryMatches = tracks.filter(
      (t) =>
        t.language === preferredLanguage &&
        t.role !== 'commentary' &&
        t.role !== 'descriptive'
    );
    if (nonCommentaryMatches.length > 0) {
      return [...nonCommentaryMatches].sort(
        (a, b) => scoreTrack(b, preferredLanguage) - scoreTrack(a, preferredLanguage)
      )[0];
    }
    // Note: intentionally do NOT switch from full audio to commentary just because
    // commentary happens to share the preferred language. Fall through to best main track.
  }

  // Sensible default: prefer non-commentary Japanese or first non-commentary track
  const mainTracks = tracks.filter(
    (t) => t.role !== 'commentary' && t.role !== 'descriptive'
  );
  if (mainTracks.length > 0) {
    return mainTracks[0];
  }
  return tracks[0];
}

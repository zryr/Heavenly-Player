import type {
  Anime4KMode,
  Anime4KQuality,
  BuiltInColorPresetId,
  CustomVisualPreset,
  VideoColorSettings,
} from '../types/player';

export interface BuiltInVisualPreset {
  id: BuiltInColorPresetId;
  name: string;
  description: string;
  color: Omit<VideoColorSettings, 'preset'>;
}

export const NEUTRAL_COLOR_VALUES: Omit<VideoColorSettings, 'preset'> = {
  brightness: 1,
  contrast: 1,
  saturation: 1,
  gamma: 1,
  warmth: 0,
  hue: 0,
};

export const BUILT_IN_VISUAL_PRESETS: readonly BuiltInVisualPreset[] = [
  {
    id: 'neutral',
    name: 'Natural',
    description: 'Reference source colors with neutral 1.00 gamma',
    color: { ...NEUTRAL_COLOR_VALUES },
  },
  {
    id: 'anime-4k',
    name: 'Anime 4K',
    description: 'Crisp Anime + Vivid Pop',
    // Midpoint of the two looks, rounded to the slider step. No resolution change.
    color: { brightness: 1.04, contrast: 1.19, saturation: 1.42, gamma: 1.12, warmth: 0, hue: 0 },
  },
  {
    id: 'crisp-anime',
    name: 'Crisp Anime',
    description: 'Clean contrast and punchy cel saturation',
    color: { brightness: 1.02, contrast: 1.24, saturation: 1.24, gamma: 1.08, warmth: -4, hue: 0 },
  },
  {
    id: 'warm-cinema',
    name: 'Warm Cinema',
    description: 'Gentle filmic contrast with warm highlights',
    color: { brightness: 0.98, contrast: 1.08, saturation: 1.04, gamma: 0.96, warmth: 10, hue: 0 },
  },
  {
    id: 'vivid-pop',
    name: 'Vivid Pop',
    description: 'Lifted midtones and rich chroma for bright scenes',
    color: { brightness: 1.06, contrast: 1.14, saturation: 1.6, gamma: 1.16, warmth: 4, hue: 0 },
  },
  {
    id: 'night-soft',
    name: 'Night Soft',
    description: 'Comfortable low-glare warmth for late viewing',
    color: { brightness: 0.88, contrast: 0.96, saturation: 0.92, gamma: 0.92, warmth: 14, hue: 0 },
  },
  {
    id: 'dark',
    name: 'Dark Room',
    description: 'Deeper shadows with preserved midtone detail',
    color: { brightness: 0.94, contrast: 1.14, saturation: 1.02, gamma: 0.86, warmth: 0, hue: 0 },
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    description: 'High-contrast manga ink monochrome look',
    color: { brightness: 1.0, contrast: 1.18, saturation: 0, gamma: 1.02, warmth: 0, hue: 0 },
  },
];

export function getBuiltInVisualPreset(id: string): BuiltInVisualPreset | undefined {
  return BUILT_IN_VISUAL_PRESETS.find((p) => p.id === id);
}

const previousLooks: Record<string, number[]> = {
  'anime-4k': [1.02, 1.11, 1.22, 1.06, 0, 0],
  'crisp-anime': [1.02, 1.1, 1.16, 1.05, -2, 0],
  'vivid-pop': [1.03, 1.12, 1.28, 1.08, 2, 0],
};

// Only migrate the exact look bundled with the old Mode A preset. Preserve manual
// adjustments, independently selected shaders and user-created preset definitions.
export function migrateAnimeLook(color: VideoColorSettings, anime4kMode: Anime4KMode, quality: Anime4KQuality) {
  if (
    color.preset === 'anime-4k' && color.brightness === 1.01 && color.contrast === 1.06 &&
    color.saturation === 1.12 && color.gamma === 1.04 && color.warmth === 0 && color.hue === 0
  ) {
    return {
      color: { preset: color.preset, ...getBuiltInVisualPreset('anime-4k')!.color },
      anime4kMode: anime4kMode === 'A' && quality === 'mid' ? 'off' as const : anime4kMode,
    };
  }
  // Update only unedited built-ins from before the stronger preset curves.
  const previous = previousLooks[color.preset];
  if (Array.isArray(previous) &&
      [color.brightness, color.contrast, color.saturation, color.gamma, color.warmth, color.hue]
        .every((value, i) => value === previous[i])) {
    return { color: { preset: color.preset, ...getBuiltInVisualPreset(color.preset)!.color }, anime4kMode };
  }
  return { color, anime4kMode };
}

/**
 * Pure reference math for true nonlinear midtone Gamma (VLC/mpv convention):
 *   out = clamp(in, 0, 1) ^ (1 / gamma)
 * - gamma = 1.00 -> identity (neutral)
 * - gamma > 1.00 -> lifts midtones while keeping 0.0 (black) and 1.0 (white) anchored
 * - gamma < 1.00 -> deepens midtones while keeping 0.0 and 1.0 anchored
 */
export function applyNonlinearGammaChannel(normalized01: number, gamma: number): number {
  const clamped = Math.max(0, Math.min(1, normalized01));
  const safeGamma = Math.max(0.25, Math.min(4, gamma));
  if (Math.abs(safeGamma - 1) < 0.0005) return clamped;
  return Math.pow(clamped, 1 / safeGamma);
}

/**
 * Builds the CSS `filter` string for video elements (strictly NOT applied to subtitles/UI).
 * Use the same sRGB channel transfer as the shader for gamma and white balance.
 */
export function buildVideoColorFilterCss(
  color: Omit<VideoColorSettings, 'preset'>,
  options?: { bypass?: boolean; transferId?: string }
): string {
  if (options?.bypass) return 'none';
  const parts: string[] = [];
  if (Math.abs(color.brightness - 1) > 0.001) {
    parts.push(`brightness(${color.brightness.toFixed(2)})`);
  }
  if (Math.abs(color.contrast - 1) > 0.001) {
    parts.push(`contrast(${color.contrast.toFixed(2)})`);
  }
  if (Math.abs(color.gamma - 1) > 0.005 || color.warmth !== 0) {
    parts.push(`url(#${options?.transferId ?? 'hp-video-gamma'})`);
  }
  if (Math.abs(color.saturation - 1) > 0.001) {
    parts.push(`saturate(${color.saturation.toFixed(2)})`);
  }
  if (color.hue !== 0) parts.push(`hue-rotate(${color.hue}deg)`);
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function warmthGain(warmth: number): number {
  return Math.max(-30, Math.min(30, warmth)) / 100;
}

export function sanitizePresetName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, 32);
}

export function createCustomVisualPreset(params: {
  name: string;
  shaderMode: Anime4KMode;
  shaderQuality: Anime4KQuality;
  color: Omit<VideoColorSettings, 'preset'>;
  now?: number;
}): CustomVisualPreset {
  const now = params.now ?? Date.now();
  const cleanName = sanitizePresetName(params.name) || 'Custom Look';
  return {
    schemaVersion: 2,
    id: `custom:${now}:${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    shaderMode: params.shaderMode,
    shaderQuality: params.shaderQuality,
    color: {
      brightness: params.color.brightness,
      contrast: params.color.contrast,
      saturation: params.color.saturation,
      gamma: params.color.gamma,
      warmth: params.color.warmth,
      hue: params.color.hue,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function renameCustomPresetList(
  presets: CustomVisualPreset[],
  id: string,
  newName: string,
  now = Date.now()
): CustomVisualPreset[] {
  const clean = sanitizePresetName(newName);
  if (!clean) return presets;
  return presets.map((p) => (p.id === id ? { ...p, name: clean, updatedAt: now } : p));
}

export function updateCustomPresetList(
  presets: CustomVisualPreset[],
  id: string,
  patch: {
    shaderMode: Anime4KMode;
    shaderQuality: Anime4KQuality;
    color: Omit<VideoColorSettings, 'preset'>;
  },
  now = Date.now()
): CustomVisualPreset[] {
  return presets.map((p) =>
    p.id === id
      ? {
          ...p,
          schemaVersion: 2,
          shaderMode: patch.shaderMode,
          shaderQuality: patch.shaderQuality,
          color: { ...patch.color },
          updatedAt: now,
        }
      : p
  );
}

export function deleteCustomPresetList(
  presets: CustomVisualPreset[],
  id: string
): CustomVisualPreset[] {
  return presets.filter((p) => p.id !== id);
}

/**
 * Resolves applying a custom preset when WebGL2 shaders may or may not be supported on this device.
 * Always applies all supported color settings and reports explicitly if the saved shader mode is unavailable.
 */
export function resolveCustomPresetApplication(
  preset: CustomVisualPreset,
  webgl2Supported: boolean
): {
  color: VideoColorSettings;
  shaderMode: Anime4KMode;
  shaderQuality: Anime4KQuality;
  unavailableNotice: string | null;
} {
  const color: VideoColorSettings = {
    preset: preset.id,
    ...preset.color,
  };
  if (preset.shaderMode !== 'off' && !webgl2Supported) {
    return {
      color,
      shaderMode: 'off',
      shaderQuality: preset.shaderQuality,
      unavailableNotice: `Applied color settings from "${preset.name}", but Anime4K ${preset.shaderMode} is unavailable because WebGL2 is not supported on this device.`,
    };
  }
  return {
    color,
    shaderMode: preset.shaderMode,
    shaderQuality: preset.shaderQuality,
    unavailableNotice: null,
  };
}

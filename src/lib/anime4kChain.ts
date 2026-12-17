/**
 * Anime4K shader chain mapping and pass planner.
 * Adapted from creedweb3/anime4nerd/src/chain.ts (MIT License) for bloc97/Anime4K v4.
 */

import type { Anime4KMode, Anime4KQuality } from '../types/player';
import { evalRpn, type HookPass } from './mpvHooks';

export const HOOK_MAIN = 'MAIN';

export interface Anime4KModeMeta {
  id: Anime4KMode;
  label: string;
  shortLabel: string;
  description: string;
  costTier: 'none' | 'light' | 'standard' | 'heavy';
}

export const ANIME4K_MODE_OPTIONS: readonly Anime4KModeMeta[] = [
  {
    id: 'off',
    label: 'Default · no shader',
    shortLabel: 'Off',
    description: 'Native source without upscaling',
    costTier: 'none',
  },
  {
    id: 'lite',
    label: 'Lite',
    shortLabel: 'Lite',
    description: 'One pass · sharpen and scale up to 2× for slower devices',
    costTier: 'light',
  },
  {
    id: 'A',
    label: 'Mode A',
    shortLabel: 'Mode A',
    description: 'Restore & upscale soft lines',
    costTier: 'standard',
  },
  {
    id: 'B',
    label: 'Mode B',
    shortLabel: 'Mode B',
    description: 'Soft restore, keeps grain',
    costTier: 'standard',
  },
  {
    id: 'C',
    label: 'Mode C',
    shortLabel: 'Mode C',
    description: 'Denoise & upscale clean sources',
    costTier: 'standard',
  },
  {
    id: 'A+A',
    label: 'Mode A+A',
    shortLabel: 'Mode A+A',
    description: 'Extra restore pass · sharper',
    costTier: 'heavy',
  },
  {
    id: 'B+B',
    label: 'Mode B+B',
    shortLabel: 'Mode B+B',
    description: 'Extra soft restore · heavier',
    costTier: 'heavy',
  },
  {
    id: 'C+A',
    label: 'Mode C+A',
    shortLabel: 'Mode C+A',
    description: 'Denoise, upscale, then restore',
    costTier: 'heavy',
  },
];

/**
 * Maps each Anime4K mode + quality tier (`mid` = M CNN weights, `high` = VL CNN weights)
 * to the exact ordered bloc97/Anime4K GLSL shader files.
 *
 * Chain mapping matches upstream bloc97/Anime4K & creedweb3/anime4nerd/src/chain.ts:
 * - A:   Clamp -> Restore_CNN -> Upscale_CNN_x2
 * - B:   Clamp -> Restore_CNN_Soft -> Upscale_CNN_x2
 * - C:   Clamp -> Upscale_Denoise_CNN_x2
 * - A+A: Clamp -> Restore_CNN -> Upscale_CNN_x2 -> Restore_CNN_M
 * - B+B: Clamp -> Restore_CNN_Soft -> Upscale_CNN_x2 -> Restore_CNN_Soft_M
 * - C+A: Clamp -> Upscale_Denoise_CNN_x2 -> Restore_CNN_M
 */
export function getAnime4KShaderFiles(
  mode: Anime4KMode,
  quality: Anime4KQuality = 'mid'
): string[] {
  if (mode === 'off' || mode === 'lite') return [];
  const tier = quality === 'high' ? 'VL' : 'M';
  const files: string[] = ['Anime4K_Clamp_Highlights.glsl'];

  if (mode === 'A' || mode === 'A+A') {
    files.push(`Anime4K_Restore_CNN_${tier}.glsl`);
  } else if (mode === 'B' || mode === 'B+B') {
    files.push(`Anime4K_Restore_CNN_Soft_${tier}.glsl`);
  }

  if (mode === 'C' || mode === 'C+A') {
    files.push(`Anime4K_Upscale_Denoise_CNN_x2_${tier}.glsl`);
  } else {
    files.push(`Anime4K_Upscale_CNN_x2_${tier}.glsl`);
  }

  if (mode === 'A+A' || mode === 'C+A') {
    files.push('Anime4K_Restore_CNN_M.glsl');
  } else if (mode === 'B+B') {
    files.push('Anime4K_Restore_CNN_Soft_M.glsl');
  }

  return files;
}

export interface Size2D {
  w: number;
  h: number;
}

// Estimate only the pooled shader textures and two output surfaces. The decoder,
// subtitle canvas and Safari compositor still need their own memory.
export function shaderBufferBytes(slots: Size2D[], output: Size2D, halfFloat: boolean): number {
  return slots.reduce((bytes, size, i) =>
    bytes + size.w * size.h * (i > 0 && halfFloat ? 8 : 4), output.w * output.h * 8);
}

export function usesMobileAppleGpu(platform: string, touchPoints: number, userAgent: string): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1);
}

/** Limit added pixels to a 1080p budget, with no downscaling of larger sources. */
export function liteOutputSize(w: number, h: number, maxTextureSize: number): Size2D {
  const scale = Math.max(1, Math.min(2, Math.sqrt((1920 * 1080) / (w * h)), maxTextureSize / Math.max(w, h)));
  return { w: Math.floor(w * scale), h: Math.floor(h * scale) };
}

export interface PlanStep {
  pass: HookPass;
  out: number;
  inputs: { name: string; ref: number }[];
}

export interface ChainPlan {
  sizes: Size2D[];
  steps: PlanStep[];
  final: number;
}

function sizeResolver(
  get: (name: string) => Size2D | undefined,
  w: number,
  h: number,
  scale: number
) {
  return (ref: string): number => {
    const [name, dim] = ref.split('.');
    if (name === 'OUTPUT') return dim === 'w' ? w * scale : h * scale;
    const t = get(name === 'HOOKED' ? HOOK_MAIN : name);
    if (t) return dim === 'w' ? t.w : t.h;
    throw new Error(`Unknown texture in size expression: ${ref}`);
  };
}

export function planChain(
  passes: HookPass[],
  w: number,
  h: number,
  scale = 2
): ChainPlan {
  const sizes: Size2D[] = [{ w, h }];
  const steps: PlanStep[] = [];
  const named = new Map<string, number>([[HOOK_MAIN, 0]]);
  const sizeOf = sizeResolver(
    (n) => {
      const id = named.get(n);
      return id === undefined ? undefined : sizes[id];
    },
    w,
    h,
    scale
  );

  for (const p of passes) {
    if (p.when && evalRpn(p.when, sizeOf) === 0) continue;
    const hooked = sizes[named.get(HOOK_MAIN)!];
    const outW = p.width ? Math.round(evalRpn(p.width, sizeOf)) : hooked.w;
    const outH = p.height ? Math.round(evalRpn(p.height, sizeOf)) : hooked.h;
    const bindNames = Array.from(
      new Set([...p.binds.map((b) => (b === 'HOOKED' ? HOOK_MAIN : b)), HOOK_MAIN])
    );
    const inputs = bindNames.map((n) => {
      const id = named.get(n);
      if (id === undefined) throw new Error(`Pass "${p.desc}" binds unknown texture ${n}`);
      return { name: n, ref: id };
    });
    sizes.push({ w: outW, h: outH });
    const out = sizes.length - 1;
    steps.push({ pass: p, out, inputs });
    named.set(p.save ?? HOOK_MAIN, out);
  }

  return { sizes, steps, final: named.get(HOOK_MAIN)! };
}

/**
 * Reuses intermediate GPU textures of identical dimensions once all consumers have read them.
 * Slot 0 is always the source video frame texture and is never overwritten.
 */
export function poolTextures(plan: ChainPlan): { slotOf: number[]; slots: Size2D[] } {
  const lastRead = plan.sizes.map(() => -1);
  plan.steps.forEach((step, idx) => {
    for (const inp of step.inputs) {
      lastRead[inp.ref] = Math.max(lastRead[inp.ref], idx);
    }
  });
  lastRead[plan.final] = plan.steps.length;

  const slots: Size2D[] = [plan.sizes[0]];
  const slotOf: number[] = new Array(plan.sizes.length).fill(0);
  const slotBusyUntil: number[] = [Infinity];

  for (let stepIdx = 0; stepIdx < plan.steps.length; stepIdx++) {
    const step = plan.steps[stepIdx];
    const targetSize = plan.sizes[step.out];
    const inputSlots = new Set(step.inputs.map((i) => slotOf[i.ref]));

    let chosen = -1;
    for (let s = 1; s < slots.length; s++) {
      if (
        slots[s].w === targetSize.w &&
        slots[s].h === targetSize.h &&
        slotBusyUntil[s] < stepIdx &&
        !inputSlots.has(s)
      ) {
        chosen = s;
        break;
      }
    }

    if (chosen === -1) {
      chosen = slots.length;
      slots.push(targetSize);
      slotBusyUntil.push(-1);
    }

    slotOf[step.out] = chosen;
    slotBusyUntil[chosen] = Math.max(slotBusyUntil[chosen], lastRead[step.out]);
  }

  return { slotOf, slots };
}

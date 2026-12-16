export interface VisualizerFrameMetrics {
  /** Normalized bar heights in [0, 1] for rendering. */
  bars: number[];
  /** Overall normalized spectral energy in [0, 1]. */
  energy: number;
  /** True when music or high-energy audio is detected above threshold. */
  isHighEnergy: boolean;
}

/**
 * Computes bar levels and music / high-energy audio detection from Web Audio AnalyserNode
 * `getByteFrequencyData()` bins.
 *
 * Uses logarithmic bin grouping across bass, mids, and treble so musical energy across
 * sub-bass + harmonic mids cleanly distinguishes music/action from silence or quiet room tone.
 */
export function analyzeFrequencySpectrum(
  bins: Uint8Array,
  barCount = 16,
  energyThreshold = 0.16
): VisualizerFrameMetrics {
  const safeCount = Math.max(4, Math.min(32, barCount));
  const bars = new Array<number>(safeCount).fill(0);

  if (bins.length === 0) {
    return { bars, energy: 0, isHighEnergy: false };
  }

  // Focus on audible musical range (roughly first 85% of FFT bins)
  const usableBins = Math.max(safeCount, Math.floor(bins.length * 0.85));
  let activeBands = 0;
  let sumEnergy = 0;
  let peakBand = 0;

  for (let i = 0; i < safeCount; i++) {
    // Exponential/logarithmic edge mapping so bass has finer resolution
    const startRatio = Math.pow(i / safeCount, 1.35);
    const endRatio = Math.pow((i + 1) / safeCount, 1.35);
    const startIdx = Math.min(usableBins - 1, Math.floor(startRatio * usableBins));
    const endIdx = Math.max(startIdx + 1, Math.min(usableBins, Math.ceil(endRatio * usableBins)));

    let bandSum = 0;
    let count = 0;
    for (let b = startIdx; b < endIdx; b++) {
      bandSum += bins[b] / 255;
      count += 1;
    }
    const raw = count > 0 ? bandSum / count : 0;
    // Slight perceptual curve for subtle, organic pulsing
    const level = Math.pow(Math.min(1, raw * 1.15), 1.12);
    bars[i] = level;
    sumEnergy += level;
    if (level > peakBand) peakBand = level;
    if (level > 0.12) activeBands += 1;
  }

  const meanEnergy = sumEnergy / safeCount;
  // High-energy audio or music has both meaningful mean energy and either spectral spread or strong peak
  const isHighEnergy =
    (meanEnergy >= energyThreshold && activeBands >= Math.floor(safeCount * 0.25)) ||
    peakBand >= 0.42;

  return {
    bars,
    energy: meanEnergy,
    isHighEnergy,
  };
}

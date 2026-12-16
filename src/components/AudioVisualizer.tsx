import React, { useEffect, useRef, useState } from 'react';
import { analyzeFrequencySpectrum } from '../lib/audioVisualizerLogic';

interface AudioVisualizerProps {
  enabled: boolean;
  isPlaying: boolean;
  controlsVisible: boolean;
  miniPlayer: boolean;
  hasSkipButton?: boolean;
  getAnalyserNode: () => AnalyserNode | null;
}

const BAR_COUNT = 16;
const CANVAS_W = 136;
const CANVAS_H = 44;

/**
 * Subtle pulsing Web Audio API frequency bar chart in the bottom-right corner of the video stage.
 * Automatically fades in when music or high-energy audio is detected during playback and
 * quietly fades out during silence or quiet dialogue.
 */
export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  enabled,
  isPlaying,
  controlsVisible,
  miniPlayer,
  hasSkipButton = false,
  getAnalyserNode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedBarsRef = useRef<number[]>(new Array(BAR_COUNT).fill(0));
  const [energyActive, setEnergyActive] = useState(false);
  const energyActiveRef = useRef(false);
  const holdFramesRef = useRef(0);

  useEffect(() => {
    if (!enabled || !isPlaying || miniPlayer) {
      if (energyActiveRef.current) {
        energyActiveRef.current = false;
        setEnergyActive(false);
      }
      holdFramesRef.current = 0;
      const c = canvasRef.current;
      const ctx = c?.getContext('2d');
      if (c && ctx) {
        ctx.clearRect(0, 0, c.width, c.height);
      }
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let bins: Uint8Array<ArrayBuffer> | null = null;
    let lastDraw = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);

      // Gentle frame pacing (especially under reduced motion)
      const minInterval = reducedMotion ? 90 : 32;
      if (now - lastDraw < minInterval) return;
      lastDraw = now;

      const analyser = getAnalyserNode();
      const canvas = canvasRef.current;
      if (!analyser || !canvas) return;

      if (!bins || bins.length !== analyser.frequencyBinCount) {
        bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      }
      analyser.getByteFrequencyData(bins);

      const metrics = analyzeFrequencySpectrum(bins, BAR_COUNT, 0.14);
      if (metrics.isHighEnergy) {
        holdFramesRef.current = 18; // ~0.6s smooth release tail
        if (!energyActiveRef.current) {
          energyActiveRef.current = true;
          setEnergyActive(true);
        }
      } else if (holdFramesRef.current > 0) {
        holdFramesRef.current -= 1;
        if (holdFramesRef.current === 0 && energyActiveRef.current) {
          energyActiveRef.current = false;
          setEnergyActive(false);
        }
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(CANVAS_W * dpr);
      const targetH = Math.round(CANVAS_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      const smoothed = smoothedBarsRef.current;
      const gap = 3;
      const totalGap = gap * (BAR_COUNT - 1);
      const barW = (CANVAS_W - 8 - totalGap) / BAR_COUNT;
      const baseY = CANVAS_H - 4;
      const maxBarH = CANVAS_H - 10;

      // Subtle icy-sky vertical gradient matching Heavenly Node palette
      const grad = ctx.createLinearGradient(0, baseY - maxBarH, 0, baseY);
      grad.addColorStop(0, 'rgba(186, 230, 253, 0.92)');
      grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.78)');
      grad.addColorStop(1, 'rgba(96, 165, 250, 0.42)');
      ctx.fillStyle = grad;

      const attack = reducedMotion ? 0.3 : 0.48;
      const decay = reducedMotion ? 0.14 : 0.22;

      for (let i = 0; i < BAR_COUNT; i++) {
        const target = metrics.bars[i];
        const prev = smoothed[i];
        const next = target > prev ? prev + (target - prev) * attack : prev + (target - prev) * decay;
        smoothed[i] = next;

        const barH = Math.max(2.5, next * maxBarH);
        const x = 4 + i * (barW + gap);
        const y = baseY - barH;
        const radius = Math.min(2, barW / 2);

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, [radius, radius, 1, 1]);
        ctx.fill();
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, isPlaying, miniPlayer, getAnalyserNode]);

  if (!enabled || miniPlayer) return null;

  return (
    <div
      data-testid="audio-visualizer"
      data-active={energyActive ? 'true' : 'false'}
      aria-hidden="true"
      className={`pointer-events-none absolute right-4 z-15 rounded-xl bg-[#030712]/48 backdrop-blur-xs border border-[rgba(186,230,253,0.12)] px-2.5 py-1.5 transition-all duration-300 pr-safe ${
        hasSkipButton
          ? controlsVisible
            ? 'bottom-48 sm:bottom-[168px]'
            : 'bottom-22'
          : controlsVisible
            ? 'bottom-32 sm:bottom-[108px]'
            : 'bottom-5 sm:bottom-6'
      } ${energyActive && isPlaying ? 'opacity-85 translate-y-0' : 'opacity-0 translate-y-1'}`}
    >
      <canvas
        ref={canvasRef}
        style={{ width: CANVAS_W, height: CANVAS_H }}
        className="block"
      />
    </div>
  );
};

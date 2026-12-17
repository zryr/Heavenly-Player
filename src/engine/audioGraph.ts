import {
  clampVolumeBoostPct,
  computeMasterAudioBusParams,
  EQ_FREQUENCIES,
  normalizeLoudnessMode,
  speechBands,
  levelerGain,
} from '../lib/audioLogic';
import type { AudioEqSettings, AudioLoudnessMode, SpeechBoost } from '../types/player';

interface MoviAudioRendererInternal {
  audioContext: AudioContext | null;
  gainNode: GainNode | null;
  getAudioClock: () => number;
  getPlaybackRate?: () => number;
}

/**
 * Manages the live Web Audio 5-band Equalizer graph, software Volume Boost (100–200%),
 * Dynamic Range Compressor (Dialogue / Night Mode / anti-clipping safety limiter),
 * signed audio delay, and real-time AnalyserNode for the spectrum visualizer.
 *
 * - On MoviPlayer:
 *   `gainNode -> preGain -> 5-band EQ -> boostGain -> compressor -> analyser -> destination`
 *   plus signed `getAudioClock()` wrapper for positive AND negative audio offsets.
 *
 * - On Native `<video>`:
 *   `MediaElementAudioSourceNode -> DelayNode (positive) -> preGain -> 5-band EQ -> boostGain -> compressor -> analyser -> destination`
 */
export class AudioGraphController {
  private context: AudioContext | null = null;
  private preGain: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private boostGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private nativeDelayNode: DelayNode | null = null;
  private nativeSourceNode: MediaElementAudioSourceNode | null = null;
  private nativeVideoEl: HTMLVideoElement | null = null;

  private moviRenderer: MoviAudioRendererInternal | null = null;
  private originalGetAudioClock: (() => number) | null = null;
  private splicedMoviGainNode: GainNode | null = null;

  private currentEq: AudioEqSettings = {
    bypass: false,
    preset: 'flat',
    bands: [0, 0, 0, 0, 0],
  };
  private speechBoost: SpeechBoost = 'off';
  private meter: AnalyserNode | null = null;
  private levelGain: GainNode | null = null;
  private meterTimer?: number;
  private volumeBoostPct = 100;
  private loudnessMode: AudioLoudnessMode = 'off';
  private audioDelayMs = 0;
  private graphStatus: 'connected' | 'direct' | 'unavailable' = 'direct';

  getStatus(): 'connected' | 'direct' | 'unavailable' {
    return this.graphStatus;
  }

  getAudioDelayMs(): number {
    return this.audioDelayMs;
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.analyser;
  }

  /**
   * Attaches the EQ + dynamics chain, AnalyserNode, and signed audio clock offset onto an active MoviPlayer instance.
   */
  attachToMoviPlayer(moviPlayer: unknown): boolean {
    const renderer = (moviPlayer as { audioRenderer?: MoviAudioRendererInternal } | null)
      ?.audioRenderer;
    if (!renderer) {
      this.graphStatus = 'direct';
      return false;
    }

    if (this.moviRenderer !== renderer) {
      this.restoreMoviClockWrapper();
      this.moviRenderer = renderer;
      const orig = renderer.getAudioClock.bind(renderer);
      this.originalGetAudioClock = orig;
      renderer.getAudioClock = () => {
        const base = orig();
        if (base < 0) return base;
        return Math.max(0, base + this.audioDelayMs / 1000);
      };
    }

    const ctx = renderer.audioContext;
    const gainNode = renderer.gainNode;
    if (!ctx || !gainNode) {
      return false;
    }

    if (
      this.splicedMoviGainNode === gainNode &&
      this.context === ctx &&
      this.filters.length === 5 &&
      this.boostGain &&
      this.compressor &&
      this.analyser
    ) {
      this.applyMasterBusParameters();
      this.graphStatus = 'connected';
      return true;
    }

    try {
      this.teardownFilterNodes();
      this.context = ctx;
      this.buildFilterChain(ctx);

      gainNode.disconnect();
      gainNode.connect(this.preGain!);
      this.analyser!.connect(ctx.destination);

      this.splicedMoviGainNode = gainNode;
      this.applyMasterBusParameters();
      this.graphStatus = 'connected';
      return true;
    } catch {
      try {
        gainNode.disconnect();
        gainNode.connect(ctx.destination);
      } catch {
        // Ignore
      }
      this.graphStatus = 'direct';
      return false;
    }
  }

  /**
   * Attaches the EQ + dynamics chain, AnalyserNode, and positive DelayNode onto a native HTMLVideoElement.
   */
  attachToNativeVideo(videoEl: HTMLVideoElement): boolean {
    if (
      this.nativeSourceNode?.context === this.context &&
      this.nativeVideoEl === videoEl &&
      this.context &&
      this.filters.length === 5 &&
      this.boostGain &&
      this.compressor &&
      this.analyser
    ) {
      this.applyMasterBusParameters();
      this.applyNativeDelay();
      this.graphStatus = 'connected';
      return true;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        this.graphStatus = 'unavailable';
        return false;
      }

      const ctx = this.nativeSourceNode ? this.nativeSourceNode.context as AudioContext : new AudioCtx();
      this.context = ctx;
      this.nativeVideoEl = videoEl;

      if (!this.nativeSourceNode) {
        this.nativeSourceNode = ctx.createMediaElementSource(videoEl);
      }

      this.teardownFilterNodes();
      this.nativeDelayNode = ctx.createDelay(2.5);
      this.buildFilterChain(ctx);

      this.nativeSourceNode.disconnect();
      this.nativeSourceNode.connect(this.nativeDelayNode);
      this.nativeDelayNode.connect(this.preGain!);
      this.analyser!.connect(ctx.destination);

      this.applyNativeDelay();
      this.applyMasterBusParameters();
      this.graphStatus = 'connected';
      return true;
    } catch {
      this.graphStatus = 'direct';
      return false;
    }
  }

  async resumeContextIfSuspended(): Promise<void> {
    if (this.context && this.context.state === 'suspended') {
      try {
        await this.context.resume();
      } catch {
        // Requires fresh gesture
      }
    }
  }

  setEq(eq: AudioEqSettings): void {
    this.currentEq = {
      bypass: eq.bypass,
      preset: eq.preset,
      bands: [...eq.bands] as [number, number, number, number, number],
    };
    this.applyMasterBusParameters();
  }

  setSpeechBoost(boost: SpeechBoost): void {
    this.speechBoost = boost;
    this.applyMasterBusParameters();
  }

  setAudioDynamics(boostPct: number, loudnessMode: AudioLoudnessMode): void {
    this.volumeBoostPct = clampVolumeBoostPct(boostPct);
    this.loudnessMode = normalizeLoudnessMode(loudnessMode);
    this.applyMasterBusParameters();
  }

  setAudioDelayMs(ms: number): void {
    this.audioDelayMs = Math.max(-2000, Math.min(2000, Math.round(ms)));
    this.applyNativeDelay();
  }

  private buildFilterChain(ctx: AudioContext): void {
    this.preGain = ctx.createGain();
    this.filters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type =
        idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = idx === 0 || idx === EQ_FREQUENCIES.length - 1 ? 0.7 : 1.1;
      filter.gain.value = 0;
      return filter;
    });

    this.boostGain = ctx.createGain();
    this.boostGain.gain.value = 1;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = 0;
    this.compressor.knee.value = 0;
    this.compressor.ratio.value = 1;
    this.compressor.attack.value = 0.003;
    this.compressor.release.value = 0.1;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 128;
    this.analyser.smoothingTimeConstant = 0.78;
    this.analyser.minDecibels = -85;
    this.analyser.maxDecibels = -18;

    this.preGain.connect(this.filters[0]);
    for (let i = 0; i < this.filters.length - 1; i++) {
      this.filters[i].connect(this.filters[i + 1]);
    }
    this.levelGain = ctx.createGain();
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 4096;
    this.filters[this.filters.length - 1].connect(this.meter);
    this.meter.connect(this.levelGain);
    this.levelGain.connect(this.boostGain);
    this.boostGain.connect(this.compressor);
    this.compressor.connect(this.analyser);
  }

  private applyMasterBusParameters(): void {
    if (!this.context || !this.preGain || this.filters.length !== 5) return;
    const now = this.context.currentTime;
    const tau = 0.025;
    const eq = speechBands(this.currentEq, this.speechBoost, this.loudnessMode);
    this.syncLeveler();
    const bus = computeMasterAudioBusParams(
      eq,
      this.volumeBoostPct,
      this.loudnessMode
    );

    this.preGain.gain.setTargetAtTime(bus.preGainLinear, now, tau);

    for (let i = 0; i < this.filters.length; i++) {
      const targetDb = eq.bypass ? 0 : eq.bands[i];
      this.filters[i].gain.setTargetAtTime(targetDb, now, tau);
    }

    if (this.boostGain) {
      this.boostGain.gain.setTargetAtTime(bus.postBoostGainLinear, now, tau);
    }

    if (this.compressor) {
      this.compressor.threshold.setTargetAtTime(bus.compressor.thresholdDb, now, tau);
      this.compressor.knee.setTargetAtTime(bus.compressor.kneeDb, now, tau);
      this.compressor.ratio.setTargetAtTime(bus.compressor.ratio, now, tau);
      this.compressor.attack.setTargetAtTime(bus.compressor.attackSec, now, tau);
      this.compressor.release.setTargetAtTime(bus.compressor.releaseSec, now, tau);
    }
  }

  private syncLeveler(): void {
    const ctx = this.context;
    const gain = this.levelGain?.gain;
    const meter = this.meter;
    if (!ctx || !gain || !meter) return;
    if (this.loudnessMode !== 'leveler') {
      if (this.meterTimer !== undefined) {
        window.clearInterval(this.meterTimer);
        this.meterTimer = undefined;
        gain.setTargetAtTime(1, ctx.currentTime, 0.08);
      }
      return;
    }
    if (this.meterTimer !== undefined) return;
    const data = new Float32Array(meter.fftSize);
    this.meterTimer = window.setInterval(() => {
      if (ctx.state !== 'running') return;
      meter.getFloatTimeDomainData(data);
      let energy = 0;
      for (const x of data) energy += x * x;
      const volume = this.moviRenderer?.gainNode?.gain.value ?? this.nativeVideoEl?.volume ?? 1;
      const target = levelerGain(Math.sqrt(energy / data.length), volume);
      gain.setTargetAtTime(target, ctx.currentTime, target < gain.value ? 0.12 : 1.2);
    }, 100);
  }

  private applyNativeDelay(): void {
    if (!this.nativeDelayNode || !this.context) return;
    const clampedSec = Math.max(0, Math.min(2.0, this.audioDelayMs / 1000));
    this.nativeDelayNode.delayTime.setTargetAtTime(clampedSec, this.context.currentTime, 0.02);
  }

  private teardownFilterNodes(): void {
    window.clearInterval(this.meterTimer);
    this.meterTimer = undefined;
    this.meter?.disconnect();
    this.levelGain?.disconnect();
    this.meter = null;
    this.levelGain = null;
    try {
      this.preGain?.disconnect();
      this.nativeDelayNode?.disconnect();
      this.boostGain?.disconnect();
      this.compressor?.disconnect();
      this.analyser?.disconnect();
      for (const f of this.filters) {
        f.disconnect();
      }
    } catch {
      // Ignore
    }
    this.preGain = null;
    this.nativeDelayNode = null;
    this.boostGain = null;
    this.compressor = null;
    this.analyser = null;
    this.filters = [];
  }

  private restoreMoviClockWrapper(): void {
    if (this.moviRenderer && this.originalGetAudioClock) {
      this.moviRenderer.getAudioClock = this.originalGetAudioClock;
    }
    this.moviRenderer = null;
    this.originalGetAudioClock = null;
    this.splicedMoviGainNode = null;
  }

  detachMovi(): void {
    this.restoreMoviClockWrapper();
    this.teardownFilterNodes();
    this.context = null;
    this.graphStatus = 'direct';
  }

  destroy(): void {
    this.restoreMoviClockWrapper();
    this.teardownFilterNodes();
    try {
      this.nativeSourceNode?.disconnect();
    } catch {
      // Ignore
    }
    if (this.nativeSourceNode) {
      (this.nativeSourceNode.context as AudioContext).close().catch(() => {});
    }
    this.nativeSourceNode = null;
    this.nativeVideoEl = null;
    this.context = null;
    this.graphStatus = 'direct';
  }
}

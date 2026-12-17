import type {
  MoviPlayer as MoviPlayerInstance,
  SubtitleRenderer as MoviSubtitleRenderer,
} from 'movi-player/player';
import {
  classifyAudioRole,
  classifySubtitleRole,
  formatChannelLayout,
  formatContainerLabel,
  normalizeLanguage,
  subtitleRoleLabel,
} from '../lib/format';
import { computeFileFingerprint } from '../lib/fileIdentity';
import {
  cuesToAssScript,
  getActiveCuesAtTime,
  parseSubtitleContentToCues,
} from '../lib/subtitleLogic';
import { extractConfidentSkipCues } from '../lib/chapterLogic';
import { clampMediaReadyState, type MediaReadyStateCode } from '../lib/bufferingLogic';
import { NEUTRAL_COLOR_VALUES } from '../lib/colorPresetLogic';
import { dispatchPlaybackErrorDiagnostic } from '../lib/errorDiagnosticsLogic';
import { getEngineMaxPlaybackRate, resolvePlaybackRate } from '../lib/playbackRateLogic';
import type {
  Anime4KMode,
  Anime4KQuality,
  AudioEqSettings,
  AudioLoudnessMode,
  SpeechBoost,
  EmbeddedFontAsset,
  EngineKind,
  MediaAudioTrack,
  MediaChapter,
  MediaSubtitleTrack,
  PlaybackDiagnostics,
  PlaybackStatus,
  SkipCueInterval,
  SubtitleRenderMode,
  TranscriptCue,
  VideoColorSettings,
} from '../types/player';
import { Anime4KWebGl2Processor } from './anime4kPipeline';
import { AudioGraphController } from './audioGraph';
import { extractLocalMp4Chapters } from './chapterReader';
import { DEFAULT_SUBTITLE_APPEARANCE, styleAssDialogue } from '../lib/subtitleStyleLogic';
import { JassubSubtitleEngine } from './jassubBridge';
import { extractMkvSubtitlesAndFonts, type ExtractedMkvSubTrack } from './mkvAttachmentReader';

let cachedMoviWasmBinary: Uint8Array | null = null;
let moviWasmFetchPromise: Promise<Uint8Array> | null = null;

async function loadMoviWasmBinary(): Promise<Uint8Array> {
  if (cachedMoviWasmBinary) return cachedMoviWasmBinary;
  if (!moviWasmFetchPromise) {
    const wasmUrl = new URL('./vendor/movi/movi.wasm', document.baseURI).href;
    moviWasmFetchPromise = fetch(wasmUrl)
      .then(async (resp) => {
        if (!resp.ok) {
          throw new Error(`Failed to load movi.wasm (HTTP ${resp.status})`);
        }
        const buf = await resp.arrayBuffer();
        cachedMoviWasmBinary = new Uint8Array(buf);
        return cachedMoviWasmBinary;
      })
      .catch((err) => {
        moviWasmFetchPromise = null;
        throw err;
      });
  }
  return moviWasmFetchPromise;
}

export interface MediaSessionSnapshot {
  sessionId: number;
  fileId: string | null;
  fileName: string;
  fileSize: number;
  engine: EngineKind;
  status: PlaybackStatus;
  mediaReadyState: MediaReadyStateCode;
  mediaNetworkState: number;
  currentTime: number;
  duration: number;
  bufferedRanges: Array<{ start: number; end: number }>;
  videoWidth: number;
  videoHeight: number;
  playbackRate: number;
  actualPlaybackRate: number;
  maxPlaybackRate: number;
  temporaryPlaybackRate: number | null;
  volume: number;
  muted: boolean;
  audioTracks: MediaAudioTrack[];
  subtitleTracks: MediaSubtitleTrack[];
  activeSubtitleTrackId: string | null;
  activeCues: TranscriptCue[];
  allCues: TranscriptCue[];
  chapters: MediaChapter[];
  skipCues: SkipCueInterval[];
  subtitleDelayMs: number;
  audioDelayMs: number;
  libassEnabled: boolean;
  subtitleRenderMode: SubtitleRenderMode;
  embeddedFonts: string[];
  anime4kMode: Anime4KMode;
  anime4kQuality: Anime4KQuality;
  isNativePiP: boolean;
  diagnostics: PlaybackDiagnostics;
  sourceKind: 'file' | 'url' | 'magnet';
  sourceUrl: string | null;
  errorMessage: string | null;
  recoveryPrompt: 'audio-suspended' | 'file-revoked' | null;
}

export interface MediaSessionCallbacks {
  onRefreshSurfaces?: () => void;
  onSnapshot: (snapshot: MediaSessionSnapshot) => void;
  onMediaReady: (info: {
    sessionId: number;
    fileId: string;
    fileName: string;
    fileSize: number;
    duration: number;
    audioTracks: MediaAudioTrack[];
    subtitleTracks: MediaSubtitleTrack[];
    sourceKind: 'file' | 'url' | 'magnet';
    sourceUrl: string | null;
  }) => void;
  onEnded: (sessionId: number, fileId: string) => void;
  onSaveProgress: (
    fileId: string,
    fileName: string,
    fileSize: number,
    timeSec: number,
    durationSec: number,
    sourceKind: 'file' | 'url' | 'magnet',
    sourceUrl: string | null
  ) => void;
}

function getFileExtension(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

function prefersMoviEngine(fileName: string, forceMovi?: boolean): boolean {
  if (forceMovi) return true;
  const ext = getFileExtension(fileName);
  // Always use MoviPlayer for MKV and containers browsers cannot demux natively
  if (['mkv', 'mka', 'ts', 'm2ts', 'avi', 'flv', 'ogm', 'mts'].includes(ext)) {
    return true;
  }
  return false;
}

/**
 * Single authoritative owner of the active media session and playback clock.
 *
 * - Enforces monotonic sessionId so stale async opens or late events from replaced files are ignored.
 * - Supports both MoviPlayer 0.4.1 (MKV / multi-track / ASS / signed A/V clock) and fast native <video>.
 * - Coordinates JASSUB (libass WASM) with Matroska embedded fonts, Web Audio 5-band EQ,
 *   Anime4K-WebGPU, real presented-frame FPS measurement, and iPad Safari suspension recovery.
 */
export class MediaSessionController {
  private callbacks: MediaSessionCallbacks;
  private moviCanvas: HTMLCanvasElement | null = null;
  private nativeVideo: HTMLVideoElement | null = null;
  private subtitleLayer: HTMLElement | null = null;
  private anime4kCanvas: HTMLCanvasElement | null = null;

  private sessionId = 0;
  private activeAbort: AbortController | null = null;
  private currentFile: File | null = null;
  // The resolved stream can differ from the original magnet/link. Never persist it.
  private playbackUrl: string | null = null;
  private refreshSessionId: number | null = null;
  private currentDisplayName = '';
  private currentSourceKind: 'file' | 'url' | 'magnet' = 'file';
  private currentSourceUrl: string | null = null;
  private fileId: string | null = null;
  private objectUrl: string | null = null;

  private engine: EngineKind = 'movi';
  private moviPlayer: MoviPlayerInstance | null = null;
  private audioGraph = new AudioGraphController();
  private jassub = new JassubSubtitleEngine();
  private anime4k: Anime4KWebGl2Processor;

  private status: PlaybackStatus = 'idle';
  private mediaReadyState: MediaReadyStateCode = 0;
  private mediaNetworkState = 0;
  private currentTime = 0;
  private duration = 0;
  private bufferedRanges: Array<{ start: number; end: number }> = [];
  private videoWidth = 0;
  private videoHeight = 0;
  private playbackRate = 1;
  private actualPlaybackRate = 1;
  private temporaryPlaybackRate: number | null = null;
  private volume = 1;
  private muted = false;
  private volumeBoostPct = 100;
  private loudnessMode: AudioLoudnessMode = 'off';
  private eqSettings: AudioEqSettings = {
    bypass: false,
    preset: 'flat',
    bands: [0, 0, 0, 0, 0],
  };

  private audioTracks: MediaAudioTrack[] = [];
  private subtitleTracks: MediaSubtitleTrack[] = [];
  private extractedMkvSubs: ExtractedMkvSubTrack[] = [];
  private embeddedFonts: EmbeddedFontAsset[] = [];
  private chapters: MediaChapter[] = [];
  private skipCues: SkipCueInterval[] = [];
  private activeSubtitleTrackId: string | null = null;
  private allCues: TranscriptCue[] = [];
  private activeCues: TranscriptCue[] = [];
  private subtitleDelayMs = 0;
  private audioDelayMs = 0;
  private libassEnabled = true;
  private subtitleAppearance = DEFAULT_SUBTITLE_APPEARANCE;
  private originalAss: string | null = null;
  private restyleTimer?: number;
  private anime4kMode: Anime4KMode = 'off';
  private anime4kQuality: Anime4KQuality = 'mid';
  private visualColor: Omit<VideoColorSettings, 'preset'> = { ...NEUTRAL_COLOR_VALUES };
  private bypassCompare = false;

  // Native PiP state (single video-only mirror for MoviPlayer canvas; never duplicates audio)
  private isNativePiP = false;
  private pipAttempt = 0;
  private pipListeners: AbortController | null = null;
  private canvasPipVideo: HTMLVideoElement | null = null;
  private canvasPipStream: MediaStream | null = null;

  private errorMessage: string | null = null;
  private recoveryPrompt: 'audio-suspended' | 'file-revoked' | null = null;
  private endedEmittedForSession = false;

  // Real presented-frame FPS measurement (kept strictly separate from source FPS and UI Hz)
  private uiTickTimer: number | null = null;
  private fpsSampleStartMs = 0;
  private fpsLastFrames = 0;
  private measuredFps: number | null = null;
  private framesPresented = 0;
  private framesDropped = 0;
  private displayHz: number | null = null;
  private rvfcHandle: number | null = null;
  private nativePresentedCounter = 0;
  private lastProgressSavedAt = 0;

  private diagnostics: PlaybackDiagnostics = this.createEmptyDiagnostics();

  constructor(callbacks: MediaSessionCallbacks) {
    this.callbacks = callbacks;
    this.anime4k = new Anime4KWebGl2Processor((update) => {
      if (update.status === 'active') this.anime4kMode = update.mode;
      this.diagnostics = {
        ...this.diagnostics,
        anime4kStatus: update.status,
        anime4kNote: update.note,
        anime4kBackend: update.status === 'active' ? 'webgl2' : 'none',
      };
      this.emitSnapshot();
    });
    this.measureDisplayRefreshRate();
    this.bindLifecycleHandlers();
  }

  private createEmptyDiagnostics(): PlaybackDiagnostics {
    return {
      engine: 'movi',
      container: '—',
      fileName: '',
      fileSizeBytes: 0,
      videoCodec: '—',
      videoDecoder: '—',
      resolution: '—',
      sourceFps: null,
      measuredFps: null,
      displayHz: this.displayHz,
      framesPresented: 0,
      framesDropped: 0,
      audioCodec: '—',
      audioChannels: 0,
      audioSampleRate: 0,
      audioGraphStatus: 'direct',
      subtitleRenderMode: 'off',
      embeddedFonts: [],
      anime4kStatus: 'off',
      anime4kBackend: 'none',
      maxPlaybackRate: 4,
      actualPlaybackRate: 1,
      chapterCount: 0,
      recoveryReason: null,
    };
  }

  private measureDisplayRefreshRate(): void {
    if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return;
    let frames = 0;
    let start = 0;
    const step = (ts: number) => {
      if (start === 0) start = ts;
      frames += 1;
      const elapsed = ts - start;
      if (elapsed >= 400) {
        const hz = Math.round((frames * 1000) / elapsed);
        this.displayHz = hz >= 24 && hz <= 360 ? hz : 60;
        this.diagnostics.displayHz = this.displayHz;
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  private handleVisibilityOrPageHide = () => {
    if (document.visibilityState === 'hidden' && this.fileId && this.duration > 0) {
      this.saveCurrentProgress(true);
    }
  };

  private bindLifecycleHandlers(): void {
    if (typeof window === 'undefined') return;
    document.addEventListener('visibilitychange', this.handleVisibilityOrPageHide);
    window.addEventListener('pagehide', this.handleVisibilityOrPageHide);
  }

  attachElements(els: {
    moviCanvas: HTMLCanvasElement | null;
    nativeVideo: HTMLVideoElement | null;
    subtitleLayer: HTMLElement | null;
    anime4kCanvas: HTMLCanvasElement | null;
  }): void {
    this.moviCanvas = els.moviCanvas;
    this.nativeVideo = els.nativeVideo;
    this.subtitleLayer = els.subtitleLayer;
    this.anime4kCanvas = els.anime4kCanvas;
    if (els.subtitleLayer) {
      this.jassub.mount(els.subtitleLayer);
    }
  }

  getRawVideoSource(): HTMLVideoElement | HTMLCanvasElement | null {
    if (this.engine === 'native') return this.nativeVideo;
    return this.moviCanvas;
  }

  getActiveVideoSource(): HTMLVideoElement | HTMLCanvasElement | null {
    if (this.diagnostics.anime4kStatus === 'active' && !this.bypassCompare && this.anime4kCanvas) {
      return this.anime4kCanvas;
    }
    return this.getRawVideoSource();
  }

  getAnalyserNode(): AnalyserNode | null {
    return this.audioGraph.getAnalyserNode();
  }

  getSnapshot(): MediaSessionSnapshot {
    const maxRate = getEngineMaxPlaybackRate(this.engine);
    return {
      sessionId: this.sessionId,
      fileId: this.fileId,
      fileName: this.currentDisplayName || this.currentFile?.name || '',
      fileSize: this.currentFile?.size ?? 0,
      engine: this.engine,
      status: this.status,
      mediaReadyState: this.mediaReadyState,
      mediaNetworkState: this.mediaNetworkState,
      currentTime: this.currentTime,
      duration: this.duration,
      bufferedRanges: this.bufferedRanges,
      videoWidth: this.videoWidth,
      videoHeight: this.videoHeight,
      playbackRate: this.playbackRate,
      actualPlaybackRate: this.actualPlaybackRate,
      maxPlaybackRate: maxRate,
      temporaryPlaybackRate: this.temporaryPlaybackRate,
      volume: this.volume,
      muted: this.muted,
      audioTracks: this.audioTracks,
      subtitleTracks: this.subtitleTracks,
      activeSubtitleTrackId: this.activeSubtitleTrackId,
      activeCues: this.activeCues,
      allCues: this.allCues,
      chapters: this.chapters,
      skipCues: this.skipCues,
      subtitleDelayMs: this.subtitleDelayMs,
      audioDelayMs: this.audioDelayMs,
      libassEnabled: this.libassEnabled,
      subtitleRenderMode: this.computeSubtitleRenderMode(),
      embeddedFonts: this.embeddedFonts.map((f) => f.name),
      anime4kMode: this.anime4kMode,
      anime4kQuality: this.anime4kQuality,
      isNativePiP: this.isNativePiP,
      sourceKind: this.currentSourceKind,
      sourceUrl: this.currentSourceUrl,
      diagnostics: {
        ...this.diagnostics,
        subtitleRenderMode: this.computeSubtitleRenderMode(),
        audioGraphStatus: this.audioGraph.getStatus(),
        measuredFps: this.measuredFps,
        framesPresented: this.framesPresented,
        framesDropped: this.framesDropped,
        embeddedFonts: this.embeddedFonts.map((f) => f.name),
        maxPlaybackRate: maxRate,
        actualPlaybackRate: this.actualPlaybackRate,
        chapterCount: this.chapters.length,
        recoveryReason: this.recoveryPrompt,
      },
      errorMessage: this.errorMessage,
      recoveryPrompt: this.recoveryPrompt,
    };
  }

  private computeSubtitleRenderMode(): SubtitleRenderMode {
    if (!this.activeSubtitleTrackId) return 'off';
    const track = this.subtitleTracks.find((t) => t.id === this.activeSubtitleTrackId);
    if (!track) return 'off';
    if (track.isImageBased) return 'image';
    if (this.libassEnabled && this.jassub.getStatus() === 'unavailable') return 'unavailable';
    if (this.libassEnabled && this.jassub.getStatus() === 'libass-wasm') {
      return 'libass-wasm';
    }
    return 'basic-text';
  }

  private emitSnapshot(): void {
    this.callbacks.onSnapshot(this.getSnapshot());
  }

  /**
   * Cancels any in-flight open (used by the cancellable Opening state).
   */
  cancelOpening(): void {
    if (this.status !== 'opening') return;
    this.sessionId += 1;
    this.activeAbort?.abort();
    this.activeAbort = null;
    this.teardownCurrentEngine().catch(() => {});
    this.status = 'idle';
    this.mediaReadyState = 0;
    this.mediaNetworkState = 0;
    this.currentFile = null;
    this.currentDisplayName = '';
    this.currentSourceKind = 'file';
    this.currentSourceUrl = null;
    this.playbackUrl = null;
    this.fileId = null;
    this.errorMessage = null;
    this.emitSnapshot();
  }

  /**
   * Opens a local File. Cancels any prior session cleanly and ignores late events from old files.
   */
  async openFile(
    file: File,
    options?: {
      forceMovi?: boolean;
      initialVolume?: number;
      initialMuted?: boolean;
      initialRate?: number;
      initialEq?: AudioEqSettings;
      initialVolumeBoostPct?: number;
      initialLoudnessMode?: AudioLoudnessMode;
      initialLibass?: boolean;
    }
  ): Promise<void> {
    const seq = ++this.sessionId;
    this.activeAbort?.abort();
    const abort = new AbortController();
    this.activeAbort = abort;

    if (options?.initialVolume != null) this.volume = options.initialVolume;
    if (options?.initialMuted != null) this.muted = options.initialMuted;
    if (options?.initialRate != null) this.playbackRate = options.initialRate;
    if (options?.initialEq) this.eqSettings = options.initialEq;
    if (options?.initialVolumeBoostPct != null) {
      this.volumeBoostPct = options.initialVolumeBoostPct;
    }
    if (options?.initialLoudnessMode != null) {
      this.loudnessMode = options.initialLoudnessMode;
    }
    if (options?.initialLibass != null) this.libassEnabled = options.initialLibass;
    this.audioGraph.setAudioDynamics(this.volumeBoostPct, this.loudnessMode);

    await this.teardownCurrentEngine();
    if (seq !== this.sessionId) return;
    if (seq === this.refreshSessionId) this.rebuildSurfaces();

    this.currentFile = file;
    this.currentDisplayName = file.name;
    this.currentSourceKind = 'file';
    this.currentSourceUrl = null;
    this.playbackUrl = null;
    this.status = 'opening';
    this.mediaReadyState = 0;
    this.mediaNetworkState = 2;
    this.currentTime = 0;
    this.duration = 0;
    this.bufferedRanges = [];
    this.audioTracks = [];
    this.subtitleTracks = [];
    this.extractedMkvSubs = [];
    this.embeddedFonts = [];
    this.chapters = [];
    this.skipCues = [];
    this.activeSubtitleTrackId = null;
    this.allCues = [];
    this.activeCues = [];
    this.subtitleDelayMs = 0;
    this.audioDelayMs = 0;
    this.temporaryPlaybackRate = null;
    this.audioGraph.setAudioDelayMs(0);
    this.errorMessage = null;
    this.recoveryPrompt = null;
    this.endedEmittedForSession = false;
    this.resetFpsCounter();

    const ext = getFileExtension(file.name);
    this.diagnostics = {
      ...this.createEmptyDiagnostics(),
      fileName: file.name,
      fileSizeBytes: file.size,
      container: ext ? ext.toUpperCase() : 'UNKNOWN',
    };
    this.emitSnapshot();

    try {
      const fingerprint = await computeFileFingerprint(file);
      if (seq !== this.sessionId || abort.signal.aborted) return;
      this.fileId = fingerprint;

      const useMovi = prefersMoviEngine(file.name, options?.forceMovi);
      if (useMovi) {
        await this.openWithMovi(file, seq, abort.signal);
      } else {
        const nativeOk = await this.openWithNativeVideo(file, seq, abort.signal);
        if (!nativeOk && seq === this.sessionId && !abort.signal.aborted) {
          // Seamless fallback to MoviPlayer when browser native element cannot decode the file
          await this.openWithMovi(file, seq, abort.signal);
        }
      }
    } catch (err) {
      if (seq !== this.sessionId || abort.signal.aborted) return;
      const msg = this.formatMediaError(err, file.name);
      this.status = 'error';
      this.mediaReadyState = 0;
      this.errorMessage = msg;
      this.diagnostics = { ...this.diagnostics, lastError: msg };
      dispatchPlaybackErrorDiagnostic(msg, {
        error: err,
        context: `Local file: ${file.name} (${this.engine})`,
      });
      this.emitSnapshot();
    }
  }

  /**
   * Opens a direct HTTP(S) media stream (.mp4, .mkv, .webm, .m3u8 HLS, .mpd DASH)
   * or a torrent HTTP bridge stream using MoviPlayer with native fallback.
   */
  async openUrl(
    url: string,
    options?: {
      displayName?: string;
      fileId?: string;
      sourceKind?: 'url' | 'magnet';
      sourceUrl?: string;
      initialVolume?: number;
      initialMuted?: boolean;
      initialRate?: number;
      initialEq?: AudioEqSettings;
      initialVolumeBoostPct?: number;
      initialLoudnessMode?: AudioLoudnessMode;
      initialLibass?: boolean;
    }
  ): Promise<void> {
    const seq = ++this.sessionId;
    this.activeAbort?.abort();
    const abort = new AbortController();
    this.activeAbort = abort;

    if (options?.initialVolume != null) this.volume = options.initialVolume;
    if (options?.initialMuted != null) this.muted = options.initialMuted;
    if (options?.initialRate != null) this.playbackRate = options.initialRate;
    if (options?.initialEq) this.eqSettings = options.initialEq;
    if (options?.initialVolumeBoostPct != null) {
      this.volumeBoostPct = options.initialVolumeBoostPct;
    }
    if (options?.initialLoudnessMode != null) {
      this.loudnessMode = options.initialLoudnessMode;
    }
    if (options?.initialLibass != null) this.libassEnabled = options.initialLibass;
    this.audioGraph.setAudioDynamics(this.volumeBoostPct, this.loudnessMode);

    await this.teardownCurrentEngine();
    if (seq !== this.sessionId) return;

    if (seq === this.refreshSessionId) this.rebuildSurfaces();
    const displayName = options?.displayName?.trim() || url;
    this.currentFile = null;
    this.currentDisplayName = displayName;
    this.currentSourceKind = options?.sourceKind ?? 'url';
    this.currentSourceUrl = options?.sourceUrl ?? url;
    this.playbackUrl = url;
    this.fileId = options?.fileId ?? `url:${url}`;
    this.status = 'opening';
    this.mediaReadyState = 0;
    this.mediaNetworkState = 2;
    this.currentTime = 0;
    this.duration = 0;
    this.bufferedRanges = [];
    this.audioTracks = [];
    this.subtitleTracks = [];
    this.extractedMkvSubs = [];
    this.embeddedFonts = [];
    this.chapters = [];
    this.skipCues = [];
    this.activeSubtitleTrackId = null;
    this.allCues = [];
    this.activeCues = [];
    this.subtitleDelayMs = 0;
    this.audioDelayMs = 0;
    this.temporaryPlaybackRate = null;
    this.audioGraph.setAudioDelayMs(0);
    this.errorMessage = null;
    this.recoveryPrompt = null;
    this.endedEmittedForSession = false;
    this.resetFpsCounter();

    const ext = getFileExtension(displayName.split('?')[0] || '');
    this.diagnostics = {
      ...this.createEmptyDiagnostics(),
      fileName: displayName,
      fileSizeBytes: 0,
      container: ext ? ext.toUpperCase() : 'STREAM',
    };
    this.emitSnapshot();

    const isManifestOrMkv =
      /\.(mkv|m3u8|mpd|ts|m2ts|avi|flv)(\?|$)/i.test(url) ||
      /\.(mkv|m3u8|mpd|ts|m2ts|avi|flv)$/i.test(displayName);

    try {
      if (isManifestOrMkv) {
        await this.openUrlWithMovi(url, displayName, seq, abort.signal);
      } else {
        const nativeOk = await this.openUrlWithNativeVideo(url, displayName, seq, abort.signal);
        if (!nativeOk && seq === this.sessionId && !abort.signal.aborted) {
          await this.openUrlWithMovi(url, displayName, seq, abort.signal);
        }
      }
    } catch (err) {
      if (seq !== this.sessionId || abort.signal.aborted) return;
      const msg = this.formatMediaError(err, displayName);
      this.status = 'error';
      this.mediaReadyState = 0;
      this.errorMessage = msg;
      this.diagnostics = { ...this.diagnostics, lastError: msg };
      dispatchPlaybackErrorDiagnostic(msg, {
        error: err,
        context: `Stream URL: ${displayName} (${this.engine})`,
      });
      this.emitSnapshot();
    }
  }

  private rebuildSurfaces(): void {
    if (!this.callbacks.onRefreshSurfaces) return;
    // A Web Audio source is bound to a single HTMLMediaElement for its lifetime.
    // Drop it only after the old decoder and subtitle worker have stopped.
    this.audioGraph.destroy();
    this.callbacks.onRefreshSurfaces();
    this.audioGraph.setAudioDynamics(this.volumeBoostPct, this.loudnessMode);
  }

  /** Restart the decoder without re-importing a file or replaying new-media prompts. */
  async refreshPlayback(): Promise<'cancelled' | 'paused' | 'playing' | 'blocked'> {
    const file = this.currentFile;
    const url = this.playbackUrl;
    if ((!file && !url) || this.status === 'opening' || this.refreshSessionId === this.sessionId) {
      return 'cancelled';
    }
    // Read the actual element when a seek or a visibility change has outrun the UI tick.
    const video = this.engine === 'native' ? this.nativeVideo : null;
    const position = video && Number.isFinite(video.currentTime) ? video.currentTime : this.currentTime;
    const resume = video
      ? !video.paused && !video.ended
      : this.status === 'playing' || this.status === 'buffering';
    const audioId = this.audioTracks.find(track => track.active)?.id;
    const audioDelay = this.audioDelayMs;
    const subtitleId = this.activeSubtitleTrackId;
    const subtitleDelay = this.subtitleDelayMs;
    const external = this.subtitleTracks.filter(track => track.source === 'external');
    this.flushProgress();

    // openFile/openUrl increment synchronously. A new file selection supersedes this recovery.
    const seq = this.sessionId + 1;
    this.refreshSessionId = seq;
    try {
      if (file) {
        await this.openFile(file, { forceMovi: this.engine === 'movi' });
      } else if (url) {
        await this.openUrl(url, {
          displayName: this.currentDisplayName,
          fileId: this.fileId ?? undefined,
          sourceKind: this.currentSourceKind === 'magnet' ? 'magnet' : 'url',
          sourceUrl: this.currentSourceUrl ?? undefined,
        });
      }
      if (seq !== this.sessionId) return 'cancelled';
      if (this.status === 'error') throw new Error(this.errorMessage ?? 'Could not reopen media');
      this.subtitleTracks.push(...external);
      if (audioId != null && this.audioTracks.some(track => track.id === audioId && !track.active)) {
        await this.selectAudioTrack(audioId);
      }
      if (seq !== this.sessionId) return 'cancelled';
      if (audioDelay) this.setAudioDelayMs(audioDelay);
      if (position > 0 && Number.isFinite(position)) await this.seek(position);
      if (seq !== this.sessionId) return 'cancelled';
      if (subtitleId && this.subtitleTracks.some(track => track.id === subtitleId)) {
        await this.selectSubtitleTrack(subtitleId, subtitleDelay);
      }
      if (seq !== this.sessionId) return 'cancelled';
      if (resume) await this.play();
      else this.pause();
      if (seq !== this.sessionId) return 'cancelled';
      if (!resume) return 'paused';
      return this.recoveryPrompt === 'audio-suspended' ? 'blocked' : 'playing';
    } finally {
      if (this.refreshSessionId === seq) this.refreshSessionId = null;
    }
  }

  /**
   * Switches the currently open file to MoviPlayer (for example when the user wants
   * negative audio advance on an MP4 that initially opened on the native path).
   */
  async switchToMoviEngine(): Promise<void> {
    if (!this.currentFile || this.engine === 'movi') return;
    const savedTime = this.currentTime;
    const wasPlaying = this.status === 'playing';
    const file = this.currentFile;
    await this.openFile(file, {
      forceMovi: true,
      initialVolume: this.volume,
      initialMuted: this.muted,
      initialRate: this.playbackRate,
      initialEq: this.eqSettings,
      initialVolumeBoostPct: this.volumeBoostPct,
      initialLoudnessMode: this.loudnessMode,
      initialLibass: this.libassEnabled,
    });
    if (savedTime > 0.5) {
      await this.seek(savedTime);
    }
    if (wasPlaying) {
      await this.play();
    }
  }

  private async openWithMovi(
    file: File,
    seq: number,
    signal: AbortSignal
  ): Promise<void> {
    if (!this.moviCanvas) {
      throw new Error('Video canvas is not mounted');
    }
    this.engine = 'movi';
    this.diagnostics.engine = 'movi';

    const [wasmBinary, { MoviPlayer }] = await Promise.all([
      loadMoviWasmBinary(),
      import('movi-player/player'),
    ]);
    if (seq !== this.sessionId || signal.aborted) return;
    this.mediaReadyState = 1;
    this.emitSnapshot();

    // Kick off bounded Matroska font & ASS extraction in parallel for MKV files
    const isMkv = getFileExtension(file.name) === 'mkv';
    const mkvExtractionPromise = isMkv
      ? extractMkvSubtitlesAndFonts(file, signal).catch(() => null)
      : Promise.resolve(null);

    const player = new MoviPlayer({
      source: { type: 'file', file },
      renderer: 'canvas',
      canvas: this.moviCanvas,
      wasmBinary,
      enablePreviews: false,
    });
    this.moviPlayer = player;

    // Bind MoviPlayer events guarded by monotonic sessionId
    player.on('stateChange', (state) => {
      if (seq !== this.sessionId) return;
      if (state === 'playing' || state === 'paused' || state === 'seeking' || state === 'buffering' || state === 'ready') {
        this.status = state;
        if (state === 'buffering') {
          this.mediaReadyState = this.bufferedRanges.length > 0 ? 2 : 1;
        } else if (state === 'playing' || state === 'ready' || state === 'paused') {
          this.mediaReadyState = 4;
        }
        if (state !== 'playing') {
          this.resetFpsCounter();
        }
        if (state === 'playing') {
          this.recoveryPrompt = null;
          this.audioGraph.attachToMoviPlayer(player);
          this.audioGraph.setEq(this.eqSettings);
        }
        this.emitSnapshot();
      } else if (state === 'ended') {
        this.handlePlaybackEnded(seq);
      }
    });

    player.on('timeUpdate', (t) => {
      if (seq !== this.sessionId) return;
      this.currentTime = t;
      this.syncSubtitlesAtTime(t, false);
    });

    player.on('durationChange', (d) => {
      if (seq !== this.sessionId) return;
      if (Number.isFinite(d) && d > 0) {
        this.duration = d;
      }
    });

    player.on('bufferUpdate', (ranges) => {
      if (seq !== this.sessionId) return;
      this.bufferedRanges = ranges;
    });

    player.on('ended', () => {
      if (seq !== this.sessionId) return;
      this.handlePlaybackEnded(seq);
    });

    player.on('autoplaymuted', () => {
      if (seq !== this.sessionId) return;
      this.recoveryPrompt = 'audio-suspended';
      this.emitSnapshot();
    });

    player.on('filerevoked', () => {
      if (seq !== this.sessionId) return;
      this.recoveryPrompt = 'file-revoked';
      this.saveCurrentProgress(true);
      this.emitSnapshot();
    });

    player.on('error', (err) => {
      if (seq !== this.sessionId) return;
      const msg = this.formatMediaError(err, file.name);
      this.status = 'error';
      this.mediaReadyState = 0;
      this.errorMessage = msg;
      this.diagnostics = { ...this.diagnostics, lastError: msg };
      dispatchPlaybackErrorDiagnostic(msg, {
        error: err,
        context: `MoviPlayer file: ${file.name}`,
      });
      this.emitSnapshot();
    });

    // Register a no-op MoviSubtitleRenderer bridge so MoviPlayer stops drawing its own built-in overlay
    // while our JASSUB/basic-text layer stays tightly synchronized to MoviPlayer's clock.
    const bridgeRenderer: MoviSubtitleRenderer = {
      configure: () => {},
      pushPacket: () => {},
      render: (mediaTime, vw, vh) => {
        if (seq !== this.sessionId) return;
        if (vw > 0 && vh > 0 && (vw !== this.videoWidth || vh !== this.videoHeight)) {
          this.videoWidth = vw;
          this.videoHeight = vh;
        }
        this.syncSubtitlesAtTime(mediaTime, false);
      },
      setDelay: () => {},
      clear: () => {},
      destroy: () => {},
    };
    player.setSubtitleRenderer(bridgeRenderer);

    await player.load();
    if (seq !== this.sessionId || signal.aborted) {
      try {
        await Promise.resolve(player.destroy());
      } catch {
        // ignore teardown errors
      }
      return;
    }
    this.mediaReadyState = 2;
    this.emitSnapshot();

    // Read container metadata & tracks
    const info = player.getMediaInfo();
    const vTracks = player.getVideoTracks();
    const aTracks = player.getAudioTracks();
    const sTracks = player.getSubtitleTracks();

    if (vTracks.length === 0 && aTracks.length === 0) {
      throw new Error('No playable video or audio streams found in this container.');
    }

    const primaryVideo = vTracks.find((t) => !t.isAttachedPic) ?? vTracks[0];
    this.videoWidth = primaryVideo?.width || 1280;
    this.videoHeight = primaryVideo?.height || 720;
    this.duration = player.getDuration() || info?.duration || 0;

    this.audioTracks = aTracks.map((t, idx) => {
      const lang = normalizeLanguage(t.language, t.label);
      const role = classifyAudioRole(t.label);
      const ch = formatChannelLayout(t.channels || 2);
      const titlePart = t.label && t.label.toLowerCase() !== lang.label.toLowerCase() ? ` · ${t.label}` : '';
      return {
        id: t.id,
        language: lang.code,
        languageLabel: lang.label,
        rawLanguage: t.language,
        title: t.label,
        label: `${lang.label}${titlePart} (${ch})`,
        role,
        codec: (t.codec || 'audio').toUpperCase(),
        channels: t.channels || 2,
        sampleRate: t.sampleRate || 48000,
        active: idx === 0,
      };
    });

    // Wait briefly for MKV embedded subtitle & font extraction (fast local Blob.slice)
    const extracted = await mkvExtractionPromise;
    if (seq !== this.sessionId || signal.aborted) return;

    if (extracted) {
      this.extractedMkvSubs = extracted.tracks;
      this.embeddedFonts = extracted.fonts;
    }

    this.subtitleTracks = sTracks.map((t, idx) => {
      const lang = normalizeLanguage(t.language, t.label);
      const role = classifySubtitleRole(t.label);
      const codecLower = (t.codec || '').toLowerCase();
      const isImageBased =
        t.subtitleType === 'image' ||
        /pgs|hdmv|dvdsub|vobsub|dvbsub|xsub/i.test(codecLower);
      const format: MediaSubtitleTrack['format'] = isImageBased
        ? 'bitmap'
        : codecLower.includes('ass') || codecLower.includes('ssa')
          ? 'ass'
          : codecLower.includes('vtt')
            ? 'vtt'
            : 'srt';

      // Match extracted full script content by order or track metadata
      const matchedExtracted =
        this.extractedMkvSubs[idx] ??
        this.extractedMkvSubs.find(
          (ex) =>
            (ex.trackName && t.label && ex.trackName === t.label) ||
            (ex.language && t.language && ex.language === t.language)
        );

      const roleStr = subtitleRoleLabel(role);
      const titleDisplay = t.label
        ? t.label
        : `${lang.label}${roleStr ? ` · ${roleStr}` : ''}`;

      return {
        id: `emb:${t.id}`,
        engineTrackId: t.id,
        source: 'embedded',
        format,
        language: lang.code,
        languageLabel: lang.label,
        rawLanguage: t.language,
        title: t.label,
        label: titleDisplay,
        role,
        isImageBased,
        active: false,
        rawContent: matchedExtracted?.content,
      };
    });

    // Read container chapters for Intro / Outro skip cues
    const rawChapters =
      (typeof player.getChapters === 'function' ? player.getChapters() : null) ??
      info?.chapters ??
      [];
    this.chapters = Array.isArray(rawChapters)
      ? rawChapters.map((c) => ({
          title: String(c.title || ''),
          start: Number(c.start || 0),
          end: Number(c.end || 0),
        }))
      : [];
    this.skipCues = extractConfidentSkipCues(this.chapters, this.duration);

    // Apply initial volume, mute, rate, EQ
    player.setVolume(this.volume);
    player.setMuted(this.muted);
    this.applyEnginePlaybackRate(this.playbackRate);
    this.audioGraph.attachToMoviPlayer(player);
    this.audioGraph.setEq(this.eqSettings);

    const activeAudio = this.audioTracks[0];
    this.diagnostics = {
      ...this.diagnostics,
      engine: 'movi',
      container: formatContainerLabel(info?.formatName, file.name),
      videoCodec: primaryVideo?.codecString || primaryVideo?.codec?.toUpperCase() || 'Unknown',
      videoDecoder: player.isSoftwareDecoding()
        ? `Software (${player.softwareDecodeReason() || 'FFmpeg WASM'})`
        : 'WebCodecs (Hardware preferred)',
      resolution: `${this.videoWidth}×${this.videoHeight}`,
      sourceFps: primaryVideo?.frameRate ? Number(primaryVideo.frameRate.toFixed(3)) : null,
      audioCodec: activeAudio?.codec || 'None',
      audioChannels: activeAudio?.channels || 0,
      audioSampleRate: activeAudio?.sampleRate || 0,
      embeddedFonts: this.embeddedFonts.map((f) => f.name),
      maxPlaybackRate: getEngineMaxPlaybackRate('movi'),
      actualPlaybackRate: this.actualPlaybackRate,
      chapterCount: this.chapters.length,
      lastError: undefined,
    };

    // Paint initial poster/first frame
    this.mediaReadyState = 4;
    this.mediaNetworkState = 1;
    this.status = 'ready';
    this.startUiTickLoop(seq);
    this.emitSnapshot();

    if (seq !== this.refreshSessionId) this.callbacks.onMediaReady({
      sessionId: seq,
      fileId: this.fileId!,
      fileName: file.name,
      fileSize: file.size,
      duration: this.duration,
      audioTracks: this.audioTracks,
      subtitleTracks: this.subtitleTracks,
      sourceKind: this.currentSourceKind,
      sourceUrl: this.currentSourceUrl,
    });
  }

  private async openUrlWithMovi(
    url: string,
    displayName: string,
    seq: number,
    signal: AbortSignal
  ): Promise<void> {
    if (!this.moviCanvas) {
      throw new Error('Video canvas is not mounted');
    }
    this.engine = 'movi';
    this.diagnostics.engine = 'movi';

    const [wasmBinary, { MoviPlayer }] = await Promise.all([
      loadMoviWasmBinary(),
      import('movi-player/player'),
    ]);
    if (seq !== this.sessionId || signal.aborted) return;
    this.mediaReadyState = 1;
    this.emitSnapshot();

    const player = new MoviPlayer({
      source: { type: 'url', url },
      renderer: 'canvas',
      canvas: this.moviCanvas,
      wasmBinary,
      enablePreviews: false,
    });
    this.moviPlayer = player;

    player.on('stateChange', (state) => {
      if (seq !== this.sessionId) return;
      if (
        state === 'playing' ||
        state === 'paused' ||
        state === 'seeking' ||
        state === 'buffering' ||
        state === 'ready'
      ) {
        this.status = state;
        if (state === 'buffering') {
          this.mediaReadyState = this.bufferedRanges.length > 0 ? 2 : 1;
        } else if (state === 'playing' || state === 'ready' || state === 'paused') {
          this.mediaReadyState = 4;
        }
        if (state !== 'playing') this.resetFpsCounter();
        if (state === 'playing') {
          this.recoveryPrompt = null;
          this.audioGraph.attachToMoviPlayer(player);
          this.audioGraph.setEq(this.eqSettings);
        }
        this.emitSnapshot();
      } else if (state === 'ended') {
        this.handlePlaybackEnded(seq);
      }
    });

    player.on('timeUpdate', (t) => {
      if (seq !== this.sessionId) return;
      this.currentTime = t;
      this.syncSubtitlesAtTime(t, false);
    });

    player.on('durationChange', (d) => {
      if (seq !== this.sessionId) return;
      if (Number.isFinite(d) && d > 0) this.duration = d;
    });

    player.on('bufferUpdate', (ranges) => {
      if (seq !== this.sessionId) return;
      this.bufferedRanges = ranges;
    });

    player.on('ended', () => {
      if (seq !== this.sessionId) return;
      this.handlePlaybackEnded(seq);
    });

    player.on('error', (err) => {
      if (seq !== this.sessionId) return;
      const msg = this.formatMediaError(err, displayName);
      this.status = 'error';
      this.mediaReadyState = 0;
      this.errorMessage = msg;
      this.diagnostics = { ...this.diagnostics, lastError: msg };
      dispatchPlaybackErrorDiagnostic(msg, {
        error: err,
        context: `MoviPlayer stream: ${displayName}`,
      });
      this.emitSnapshot();
    });

    const bridgeRenderer: MoviSubtitleRenderer = {
      configure: () => {},
      pushPacket: () => {},
      render: (mediaTime, vw, vh) => {
        if (seq !== this.sessionId) return;
        if (vw > 0 && vh > 0 && (vw !== this.videoWidth || vh !== this.videoHeight)) {
          this.videoWidth = vw;
          this.videoHeight = vh;
        }
        this.syncSubtitlesAtTime(mediaTime, false);
      },
      setDelay: () => {},
      clear: () => {},
      destroy: () => {},
    };
    player.setSubtitleRenderer(bridgeRenderer);

    await player.load();
    if (seq !== this.sessionId || signal.aborted) {
      try {
        await Promise.resolve(player.destroy());
      } catch {
        // ignore teardown errors
      }
      return;
    }

    const info = player.getMediaInfo();
    const videoTracks = player.getVideoTracks();
    const rawAudio = player.getAudioTracks();
    const rawSubs = player.getSubtitleTracks();

    if (videoTracks.length === 0 && rawAudio.length === 0) {
      throw new Error('No playable video or audio streams found at this URL.');
    }

    const primaryVideo = videoTracks.find((t) => !t.isAttachedPic) ?? videoTracks[0];
    this.videoWidth = primaryVideo?.width || 1280;
    this.videoHeight = primaryVideo?.height || 720;
    this.duration = player.getDuration() || info?.duration || 0;

    this.audioTracks = rawAudio.map((t, idx) => {
      const lang = normalizeLanguage(t.language, t.label);
      const role = classifyAudioRole(t.label);
      const ch = formatChannelLayout(t.channels || 2);
      const titlePart = t.label && t.label.toLowerCase() !== lang.label.toLowerCase() ? ` · ${t.label}` : '';
      return {
        id: t.id,
        language: lang.code,
        languageLabel: lang.label,
        rawLanguage: t.language,
        title: t.label,
        label: `${lang.label}${titlePart} (${(t.codec || 'Audio').toUpperCase()} ${ch})`,
        role,
        codec: (t.codec || 'unknown').toUpperCase(),
        channels: t.channels || 2,
        sampleRate: t.sampleRate || 48000,
        active: idx === 0,
      };
    });

    this.subtitleTracks = rawSubs.map((t) => {
      const lang = normalizeLanguage(t.language, t.label);
      const role = classifySubtitleRole(t.label);
      const codecLower = (t.codec || '').toLowerCase();
      const isImageBased =
        t.subtitleType === 'image' ||
        /pgs|hdmv|dvdsub|vobsub|dvbsub|xsub/i.test(codecLower);
      const format: MediaSubtitleTrack['format'] = isImageBased
        ? 'bitmap'
        : codecLower.includes('ass') || codecLower.includes('ssa')
          ? 'ass'
          : codecLower.includes('vtt')
            ? 'vtt'
            : 'srt';
      const roleStr = subtitleRoleLabel(role);
      const titleDisplay = t.label
        ? t.label
        : `${lang.label}${roleStr ? ` · ${roleStr}` : ''}`;
      return {
        id: `emb:${t.id}`,
        engineTrackId: t.id,
        source: 'embedded',
        format,
        language: lang.code,
        languageLabel: lang.label,
        rawLanguage: t.language,
        title: t.label,
        label: titleDisplay,
        role,
        isImageBased,
        active: false,
      };
    });

    const rawChapters =
      (typeof player.getChapters === 'function' ? player.getChapters() : null) ??
      info?.chapters ??
      [];
    this.chapters = Array.isArray(rawChapters)
      ? rawChapters.map((c) => ({
          title: String(c.title || ''),
          start: Number(c.start || 0),
          end: Number(c.end || 0),
        }))
      : [];
    this.skipCues = extractConfidentSkipCues(this.chapters, this.duration);

    player.setVolume(this.volume);
    player.setMuted(this.muted);
    this.applyEnginePlaybackRate(this.playbackRate);
    this.audioGraph.attachToMoviPlayer(player);
    this.audioGraph.setEq(this.eqSettings);

    const activeAudio = this.audioTracks[0];
    this.diagnostics = {
      ...this.diagnostics,
      engine: 'movi',
      container: formatContainerLabel(info?.formatName, displayName),
      videoCodec: primaryVideo?.codecString || primaryVideo?.codec?.toUpperCase() || 'Stream',
      videoDecoder: player.isSoftwareDecoding()
        ? `Software (${player.softwareDecodeReason() || 'FFmpeg WASM'})`
        : 'WebCodecs / Stream',
      resolution: `${this.videoWidth}×${this.videoHeight}`,
      sourceFps: primaryVideo?.frameRate ? Number(primaryVideo.frameRate.toFixed(3)) : null,
      audioCodec: activeAudio?.codec || 'None',
      audioChannels: activeAudio?.channels || 0,
      audioSampleRate: activeAudio?.sampleRate || 0,
      maxPlaybackRate: getEngineMaxPlaybackRate('movi'),
      actualPlaybackRate: this.actualPlaybackRate,
      chapterCount: this.chapters.length,
      lastError: undefined,
    };

    this.mediaReadyState = 4;
    this.mediaNetworkState = 1;
    this.status = 'ready';
    this.startUiTickLoop(seq);
    this.emitSnapshot();

    if (seq !== this.refreshSessionId) this.callbacks.onMediaReady({
      sessionId: seq,
      fileId: this.fileId!,
      fileName: displayName,
      fileSize: 0,
      duration: this.duration,
      audioTracks: this.audioTracks,
      subtitleTracks: this.subtitleTracks,
      sourceKind: this.currentSourceKind,
      sourceUrl: this.currentSourceUrl,
    });
  }

  private async openUrlWithNativeVideo(
    url: string,
    displayName: string,
    seq: number,
    signal: AbortSignal
  ): Promise<boolean> {
    const video = this.nativeVideo;
    if (!video) return false;
    this.engine = 'native';

    return new Promise<boolean>((resolve) => {
      let settled = false;

      const syncOpeningState = () => {
        if (settled || seq !== this.sessionId) return;
        this.mediaReadyState = clampMediaReadyState(video.readyState);
        this.mediaNetworkState = video.networkState;
        const ranges: Array<{ start: number; end: number }> = [];
        for (let i = 0; i < video.buffered.length; i++) {
          ranges.push({ start: video.buffered.start(i), end: video.buffered.end(i) });
        }
        this.bufferedRanges = ranges;
        if (Number.isFinite(video.duration) && video.duration > 0) {
          this.duration = video.duration;
        }
        this.emitSnapshot();
      };

      const cleanupTemp = () => {
        video.removeEventListener('loadstart', syncOpeningState);
        video.removeEventListener('loadedmetadata', syncOpeningState);
        video.removeEventListener('progress', syncOpeningState);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanupTemp();
        resolve(false);
      };

      const onError = () => {
        if (settled) return;
        settled = true;
        cleanupTemp();
        video.removeAttribute('src');
        video.load();
        resolve(false);
      };

      const onLoaded = () => {
        if (settled || seq !== this.sessionId) return;
        settled = true;
        cleanupTemp();

        if (video.videoWidth === 0 || video.videoHeight === 0) {
          video.removeAttribute('src');
          video.load();
          resolve(false);
          return;
        }

        this.videoWidth = video.videoWidth;
        this.videoHeight = video.videoHeight;
        this.duration = Number.isFinite(video.duration) ? video.duration : 0;
        this.mediaReadyState = clampMediaReadyState(video.readyState);
        this.mediaNetworkState = video.networkState;
        video.volume = this.volume;
        video.muted = this.muted;
        this.applyEnginePlaybackRate(this.playbackRate);

        this.audioGraph.attachToNativeVideo(video);
        this.audioGraph.setEq(this.eqSettings);

        this.audioTracks = [
          {
            id: 0,
            language: 'und',
            languageLabel: 'Default',
            label: 'Default Audio Track',
            role: 'main',
            codec: 'Native',
            channels: 2,
            sampleRate: 48000,
            active: true,
          },
        ];

        this.bindNativeVideoEvents(video, seq);
        this.diagnostics = {
          ...this.diagnostics,
          engine: 'native',
          container: getFileExtension(displayName.split('?')[0] || '').toUpperCase() || 'STREAM',
          videoCodec: 'Native Browser Stream',
          videoDecoder: 'HTMLVideoElement (Hardware preferred)',
          resolution: `${this.videoWidth}×${this.videoHeight}`,
          sourceFps: null,
          audioCodec: 'Native',
          audioChannels: 2,
          audioSampleRate: 48000,
          maxPlaybackRate: getEngineMaxPlaybackRate('native'),
          actualPlaybackRate: this.actualPlaybackRate,
          chapterCount: 0,
          lastError: undefined,
        };

        this.status = 'ready';
        this.startUiTickLoop(seq);
        this.startNativeRvfc(video, seq);
        this.emitSnapshot();

        if (seq !== this.refreshSessionId) this.callbacks.onMediaReady({
          sessionId: seq,
          fileId: this.fileId!,
          fileName: displayName,
          fileSize: 0,
          duration: this.duration,
          audioTracks: this.audioTracks,
          subtitleTracks: this.subtitleTracks,
          sourceKind: this.currentSourceKind,
          sourceUrl: this.currentSourceUrl,
        });
        resolve(true);
      };

      signal.addEventListener('abort', onAbort, { once: true });
      video.addEventListener('loadstart', syncOpeningState);
      video.addEventListener('loadedmetadata', syncOpeningState);
      video.addEventListener('progress', syncOpeningState);
      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.crossOrigin = 'anonymous';
      video.src = url;
      video.load();
    });
  }

  private async openWithNativeVideo(
    file: File,
    seq: number,
    signal: AbortSignal
  ): Promise<boolean> {
    const video = this.nativeVideo;
    if (!video) return false;

    this.engine = 'native';
    const url = URL.createObjectURL(file);
    this.objectUrl = url;

    return new Promise<boolean>((resolve) => {
      let settled = false;

      const syncOpeningState = () => {
        if (settled || seq !== this.sessionId) return;
        this.mediaReadyState = clampMediaReadyState(video.readyState);
        this.mediaNetworkState = video.networkState;
        const ranges: Array<{ start: number; end: number }> = [];
        for (let i = 0; i < video.buffered.length; i++) {
          ranges.push({ start: video.buffered.start(i), end: video.buffered.end(i) });
        }
        this.bufferedRanges = ranges;
        if (Number.isFinite(video.duration) && video.duration > 0) {
          this.duration = video.duration;
        }
        this.emitSnapshot();
      };

      const cleanupTemp = () => {
        video.removeEventListener('loadstart', syncOpeningState);
        video.removeEventListener('loadedmetadata', syncOpeningState);
        video.removeEventListener('progress', syncOpeningState);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
        signal.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanupTemp();
        resolve(false);
      };

      const onError = () => {
        if (settled) return;
        settled = true;
        cleanupTemp();
        URL.revokeObjectURL(url);
        this.objectUrl = null;
        video.removeAttribute('src');
        video.load();
        resolve(false);
      };

      const onLoaded = () => {
        if (settled || seq !== this.sessionId) return;
        settled = true;
        cleanupTemp();

        // If the browser loaded audio-only for a file whose video codec it can't decode (e.g. HEVC in Chromium),
        // fall back to MoviPlayer!
        if (video.videoWidth === 0 || video.videoHeight === 0) {
          URL.revokeObjectURL(url);
          this.objectUrl = null;
          video.removeAttribute('src');
          video.load();
          resolve(false);
          return;
        }

        this.videoWidth = video.videoWidth;
        this.videoHeight = video.videoHeight;
        this.duration = Number.isFinite(video.duration) ? video.duration : 0;
        this.mediaReadyState = clampMediaReadyState(video.readyState);
        this.mediaNetworkState = video.networkState;
        video.volume = this.volume;
        video.muted = this.muted;
        this.applyEnginePlaybackRate(this.playbackRate);

        // Wire Web Audio EQ + AnalyserNode for native video
        this.audioGraph.attachToNativeVideo(video);
        this.audioGraph.setEq(this.eqSettings);

        this.audioTracks = [
          {
            id: 0,
            language: 'und',
            languageLabel: 'Default',
            label: 'Default Audio Track',
            role: 'main',
            codec: 'Native',
            channels: 2,
            sampleRate: 48000,
            active: true,
          },
        ];

        this.bindNativeVideoEvents(video, seq);
        this.diagnostics = {
          ...this.diagnostics,
          engine: 'native',
          container: getFileExtension(file.name).toUpperCase() || 'MP4',
          videoCodec: 'Native Browser Decode',
          videoDecoder: 'HTMLVideoElement (Hardware preferred)',
          resolution: `${this.videoWidth}×${this.videoHeight}`,
          sourceFps: null,
          audioCodec: 'Native',
          audioChannels: 2,
          audioSampleRate: 48000,
          maxPlaybackRate: getEngineMaxPlaybackRate('native'),
          actualPlaybackRate: this.actualPlaybackRate,
          chapterCount: 0,
          lastError: undefined,
        };

        // Parse local MP4/M4V/MOV Nero chpl chapter markers asynchronously without blocking first frame
        extractLocalMp4Chapters(file, this.duration)
          .then((chapters) => {
            if (seq !== this.sessionId || signal.aborted) return;
            if (chapters.length > 0) {
              this.chapters = chapters;
              this.skipCues = extractConfidentSkipCues(chapters, this.duration);
              this.diagnostics = { ...this.diagnostics, chapterCount: chapters.length };
              this.emitSnapshot();
            }
          })
          .catch(() => {});

        this.status = 'ready';
        this.startUiTickLoop(seq);
        this.startNativeRvfc(video, seq);
        this.emitSnapshot();

        if (seq !== this.refreshSessionId) this.callbacks.onMediaReady({
          sessionId: seq,
          fileId: this.fileId!,
          fileName: file.name,
          fileSize: file.size,
          duration: this.duration,
          audioTracks: this.audioTracks,
          subtitleTracks: this.subtitleTracks,
          sourceKind: this.currentSourceKind,
          sourceUrl: this.currentSourceUrl,
        });
        resolve(true);
      };

      signal.addEventListener('abort', onAbort, { once: true });
      video.addEventListener('loadstart', syncOpeningState);
      video.addEventListener('loadedmetadata', syncOpeningState);
      video.addEventListener('progress', syncOpeningState);
      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
      video.src = url;
      video.load();
    });
  }

  private nativeListenersCleanup: (() => void) | null = null;

  private bindNativeVideoEvents(video: HTMLVideoElement, seq: number): void {
    this.nativeListenersCleanup?.();

    const onPlay = () => {
      if (seq !== this.sessionId) return;
      this.status = 'playing';
      this.recoveryPrompt = null;
      this.audioGraph.resumeContextIfSuspended().catch(() => {});
      this.emitSnapshot();
    };
    const onPause = () => {
      if (seq !== this.sessionId) return;
      if (this.status !== 'ended') {
        this.status = 'paused';
        this.resetFpsCounter();
        this.saveCurrentProgress(true);
        this.emitSnapshot();
      }
    };
    const onSeeking = () => {
      if (seq !== this.sessionId) return;
      this.status = 'seeking';
      this.resetFpsCounter();
      this.emitSnapshot();
    };
    const onSeeked = () => {
      if (seq !== this.sessionId) return;
      this.currentTime = video.currentTime;
      this.status = video.paused ? 'paused' : 'playing';
      this.syncSubtitlesAtTime(video.currentTime, true);
      this.saveCurrentProgress(true);
      this.emitSnapshot();
    };
    const onWaiting = () => {
      if (seq !== this.sessionId) return;
      this.mediaReadyState = clampMediaReadyState(video.readyState);
      this.mediaNetworkState = video.networkState;
      this.status = 'buffering';
      this.resetFpsCounter();
      this.emitSnapshot();
    };
    const onBufferProgress = () => {
      if (seq !== this.sessionId) return;
      this.mediaReadyState = clampMediaReadyState(video.readyState);
      this.mediaNetworkState = video.networkState;
      if (this.status === 'buffering' || this.status === 'opening') {
        const ranges: Array<{ start: number; end: number }> = [];
        for (let i = 0; i < video.buffered.length; i++) {
          ranges.push({ start: video.buffered.start(i), end: video.buffered.end(i) });
        }
        this.bufferedRanges = ranges;
        this.emitSnapshot();
      }
    };
    const onPlaying = () => {
      if (seq !== this.sessionId) return;
      this.mediaReadyState = clampMediaReadyState(video.readyState);
      this.mediaNetworkState = video.networkState;
      this.status = 'playing';
      this.emitSnapshot();
    };
    const onEnded = () => {
      if (seq !== this.sessionId) return;
      this.handlePlaybackEnded(seq);
    };
    const onError = () => {
      if (seq !== this.sessionId) return;
      const errCode = video.error?.code;
      const msg =
        errCode === 4
          ? 'Unsupported video or audio codec in browser native playback.'
          : video.error?.message || 'Native media playback failed.';
      this.status = 'error';
      this.mediaReadyState = clampMediaReadyState(video.readyState);
      this.mediaNetworkState = video.networkState;
      this.errorMessage = msg;
      this.diagnostics = { ...this.diagnostics, lastError: msg };
      dispatchPlaybackErrorDiagnostic(msg, {
        context: `Native video (${this.currentDisplayName || 'media'}) · code=${errCode ?? 'unknown'}`,
      });
      this.emitSnapshot();
    };

    video.addEventListener('play', onPlay);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeking', onSeeking);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('progress', onBufferProgress);
    video.addEventListener('canplay', onBufferProgress);
    video.addEventListener('canplaythrough', onBufferProgress);
    video.addEventListener('stalled', onBufferProgress);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);

    this.nativeListenersCleanup = () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('progress', onBufferProgress);
      video.removeEventListener('canplay', onBufferProgress);
      video.removeEventListener('canplaythrough', onBufferProgress);
      video.removeEventListener('stalled', onBufferProgress);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
    };
  }

  private startNativeRvfc(video: HTMLVideoElement, seq: number): void {
    const rvfc = (video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
      cancelVideoFrameCallback?: (id: number) => void;
    }).requestVideoFrameCallback;

    if (!rvfc) return;
    const onFrame = () => {
      if (seq !== this.sessionId || this.engine !== 'native') return;
      this.nativePresentedCounter += 1;
      this.syncSubtitlesAtTime(video.currentTime, false);
      this.rvfcHandle = rvfc.call(video, onFrame);
    };
    this.rvfcHandle = rvfc.call(video, onFrame);
  }

  private handlePlaybackEnded(seq: number): void {
    if (seq !== this.sessionId) return;
    this.status = 'ended';
    this.resetFpsCounter();
    if (this.duration > 0) {
      this.currentTime = this.duration;
    }
    this.saveCurrentProgress(true);
    this.emitSnapshot();
    if (!this.endedEmittedForSession && this.fileId) {
      this.endedEmittedForSession = true;
      this.callbacks.onEnded(seq, this.fileId);
    }
  }

  private resetFpsCounter(): void {
    this.fpsSampleStartMs = 0;
    this.fpsLastFrames = 0;
    this.measuredFps = null;
  }

  private startUiTickLoop(seq: number): void {
    if (this.uiTickTimer !== null) {
      window.clearInterval(this.uiTickTimer);
    }

    this.uiTickTimer = window.setInterval(() => {
      if (seq !== this.sessionId) return;

      if (this.engine === 'movi' && this.moviPlayer) {
        const t = this.moviPlayer.getCurrentTime();
        if (Number.isFinite(t)) this.currentTime = t;
        const d = this.moviPlayer.getDuration();
        if (Number.isFinite(d) && d > 0) this.duration = d;

        const health = this.moviPlayer.getRenderHealth();
        const stats = this.moviPlayer.getStats();
        if (health) {
          this.framesPresented = health.framesPresented;
          if (this.status === 'playing') {
            this.sampleMeasuredFps(health.framesPresented);
          }
        }
        if (typeof stats.droppedFrames === 'number') {
          this.framesDropped = stats.droppedFrames;
        }

        const bufStart = this.moviPlayer.getBufferedRangeStart();
        const bufEnd = this.moviPlayer.getBufferedTime();
        if (bufEnd > bufStart) {
          this.bufferedRanges = [{ start: bufStart, end: bufEnd }];
        }

        // Check if Safari/browser kept AudioContext suspended
        if (this.status === 'playing' && this.moviPlayer.isAudioBlockedSuspended()) {
          this.recoveryPrompt = 'audio-suspended';
        }
        // Guard EOF transition if MoviPlayer reaches the exact duration boundary
        if (
          this.status === 'playing' &&
          this.duration > 0 &&
          this.currentTime >= this.duration - 0.04 &&
          this.moviPlayer.getState() !== 'playing'
        ) {
          this.handlePlaybackEnded(seq);
          return;
        }
      } else if (this.engine === 'native' && this.nativeVideo) {
        const v = this.nativeVideo;
        this.currentTime = v.currentTime;
        if (Number.isFinite(v.duration) && v.duration > 0) this.duration = v.duration;
        this.mediaReadyState = clampMediaReadyState(v.readyState);
        this.mediaNetworkState = v.networkState;

        const ranges: Array<{ start: number; end: number }> = [];
        for (let i = 0; i < v.buffered.length; i++) {
          ranges.push({ start: v.buffered.start(i), end: v.buffered.end(i) });
        }
        this.bufferedRanges = ranges;

        const q = v.getVideoPlaybackQuality?.();
        const totalFrames = q?.totalVideoFrames || this.nativePresentedCounter;
        this.framesPresented = totalFrames;
        this.framesDropped = q?.droppedVideoFrames || 0;
        if (this.status === 'playing') {
          this.sampleMeasuredFps(totalFrames);
        }
      }

      this.syncSubtitlesAtTime(this.currentTime, false);
      this.saveCurrentProgress(false);
      this.emitSnapshot();
    }, 125);
  }

  private sampleMeasuredFps(cumulativeFrames: number): void {
    const now = performance.now();
    if (this.fpsSampleStartMs === 0 || cumulativeFrames < this.fpsLastFrames) {
      this.fpsSampleStartMs = now;
      this.fpsLastFrames = cumulativeFrames;
      return;
    }
    const elapsedMs = now - this.fpsSampleStartMs;
    if (elapsedMs >= 750) {
      const delta = cumulativeFrames - this.fpsLastFrames;
      this.measuredFps = Number(((delta * 1000) / elapsedMs).toFixed(1));
      this.fpsSampleStartMs = now;
      this.fpsLastFrames = cumulativeFrames;
    }
  }

  private saveCurrentProgress(force: boolean): void {
    if (this.refreshSessionId === this.sessionId) return;
    if (!this.fileId || (!this.currentFile && !this.currentSourceUrl) || this.duration <= 0) return;
    const now = Date.now();
    if (!force && now - this.lastProgressSavedAt < 3000) return;
    this.lastProgressSavedAt = now;
    this.callbacks.onSaveProgress(
      this.fileId,
      this.currentDisplayName || this.currentFile?.name || 'Untitled',
      this.currentFile?.size ?? 0,
      this.currentTime,
      this.duration,
      this.currentSourceKind,
      this.currentSourceUrl
    );
  }

  /**
   * Immediately flushes the current playback timestamp (e.g. on pagehide / visibilitychange)
   * so IndexedDB and Continue Watching stay accurate across page reloads.
   */
  flushProgress(): void {
    this.saveCurrentProgress(true);
  }

  /* ========================== PLAYBACK COMMANDS ========================== */

  async play(): Promise<void> {
    if (this.status === 'idle' || this.status === 'error' || this.status === 'opening') return;
    this.endedEmittedForSession = false;
    await this.audioGraph.resumeContextIfSuspended();

    if (this.engine === 'movi' && this.moviPlayer) {
      if (this.status === 'ended') {
        await this.moviPlayer.seek(0);
      }
      await this.moviPlayer.play();
      this.audioGraph.attachToMoviPlayer(this.moviPlayer);
      this.audioGraph.setEq(this.eqSettings);
      this.recoveryPrompt = null;
    } else if (this.engine === 'native' && this.nativeVideo) {
      if (this.status === 'ended') {
        this.nativeVideo.currentTime = 0;
      }
      try {
        await this.nativeVideo.play();
        this.recoveryPrompt = null;
      } catch {
        this.recoveryPrompt = 'audio-suspended';
      }
    }
    this.emitSnapshot();
  }

  pause(): void {
    if (this.engine === 'movi' && this.moviPlayer) {
      this.moviPlayer.pause();
      this.status = 'paused';
    } else if (this.engine === 'native' && this.nativeVideo) {
      this.nativeVideo.pause();
      this.status = 'paused';
    }
    this.resetFpsCounter();
    this.saveCurrentProgress(true);
    this.emitSnapshot();
  }

  async togglePlay(): Promise<void> {
    if (this.status === 'playing') {
      this.pause();
    } else {
      await this.play();
    }
  }

  async seek(targetSec: number): Promise<void> {
    if (this.status === 'idle' || this.status === 'opening' || this.status === 'error') return;
    const clamped = Math.max(0, this.duration > 0 ? Math.min(this.duration, targetSec) : targetSec);
    this.currentTime = clamped;
    this.resetFpsCounter();
    if (this.status === 'ended' && clamped < this.duration - 0.5) {
      this.endedEmittedForSession = false;
    }

    if (this.engine === 'movi' && this.moviPlayer) {
      await this.moviPlayer.seek(clamped);
    } else if (this.engine === 'native' && this.nativeVideo) {
      this.nativeVideo.currentTime = clamped;
    }
    this.syncSubtitlesAtTime(clamped, true);
    this.saveCurrentProgress(true);
    this.emitSnapshot();
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.volume > 0 && this.muted) {
      this.muted = false;
    }
    if (this.engine === 'movi' && this.moviPlayer) {
      this.moviPlayer.setVolume(this.volume);
      this.moviPlayer.setMuted(this.muted);
    } else if (this.engine === 'native' && this.nativeVideo) {
      this.nativeVideo.volume = this.volume;
      this.nativeVideo.muted = this.muted;
    }
    this.emitSnapshot();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.engine === 'movi' && this.moviPlayer) {
      this.moviPlayer.setMuted(muted);
    } else if (this.engine === 'native' && this.nativeVideo) {
      this.nativeVideo.muted = muted;
    }
    this.emitSnapshot();
  }

  private applyEnginePlaybackRate(requestedRate: number): {
    appliedRate: number;
    maxRate: number;
    capped: boolean;
  } {
    const resolved = resolvePlaybackRate(requestedRate, this.engine);
    let verifiedRate = resolved.appliedRate;

    if (this.engine === 'movi' && this.moviPlayer) {
      this.moviPlayer.setPlaybackRate(resolved.appliedRate);
      // Read back real MoviPlayer playback rate
      const readback =
        typeof this.moviPlayer.getPlaybackRate === 'function'
          ? this.moviPlayer.getPlaybackRate()
          : resolved.appliedRate;
      verifiedRate = Number.isFinite(readback)
        ? Math.round(Math.min(resolved.maxRate, readback) * 100) / 100
        : resolved.appliedRate;
    } else if (this.engine === 'native' && this.nativeVideo) {
      const v = this.nativeVideo as HTMLVideoElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
        mozPreservesPitch?: boolean;
      };
      if (typeof v.preservesPitch === 'boolean') v.preservesPitch = true;
      if (typeof v.webkitPreservesPitch === 'boolean') v.webkitPreservesPitch = true;
      if (typeof v.mozPreservesPitch === 'boolean') v.mozPreservesPitch = true;
      try {
        v.playbackRate = resolved.appliedRate;
        verifiedRate = Math.round(v.playbackRate * 100) / 100;
      } catch {
        // Some browsers reject very high playbackRate — fall back safely to 4x or 2x
        for (const fallback of [4, 3, 2, 1]) {
          try {
            v.playbackRate = fallback;
            verifiedRate = Math.round(v.playbackRate * 100) / 100;
            break;
          } catch {
            // keep trying
          }
        }
      }
    }

    this.actualPlaybackRate = verifiedRate;
    return {
      appliedRate: verifiedRate,
      maxRate: resolved.maxRate,
      capped: requestedRate > verifiedRate + 0.01,
    };
  }

  setPlaybackRate(rate: number): { appliedRate: number; maxRate: number; capped: boolean } {
    const result = this.applyEnginePlaybackRate(rate);
    this.playbackRate = result.appliedRate;
    this.temporaryPlaybackRate = null;
    this.emitSnapshot();
    return result;
  }

  /**
   * Applies or clears a temporary playback speed boost (e.g. press-and-hold 2x / drag-up boost)
   * without mutating the viewer's stored normal playbackRate.
   */
  setTemporaryPlaybackRate(rate: number | null): {
    appliedRate: number;
    maxRate: number;
    capped: boolean;
  } {
    if (rate === null) {
      this.temporaryPlaybackRate = null;
      const restored = this.applyEnginePlaybackRate(this.playbackRate);
      this.emitSnapshot();
      return restored;
    }
    const result = this.applyEnginePlaybackRate(rate);
    this.temporaryPlaybackRate = result.appliedRate;
    this.emitSnapshot();
    return result;
  }

  /**
   * Immediately silences audio, pauses playback, and saves resume state (used by School Mode panic).
   */
  emergencySilenceAndSave(): void {
    try {
      this.setMuted(true);
      if (this.engine === 'movi' && this.moviPlayer) {
        this.moviPlayer.fadeOutAudio(10);
        this.moviPlayer.pause();
      } else if (this.engine === 'native' && this.nativeVideo) {
        this.nativeVideo.muted = true;
        this.nativeVideo.pause();
      }
      this.saveCurrentProgress(true);
    } catch {
      // Must never block panic redirect even if persistence or audio fails
    }
  }

  /* ========================== AUDIO TRACKS, EQ & DELAY ========================== */

  async selectAudioTrack(trackId: number): Promise<boolean> {
    if (this.engine !== 'movi' || !this.moviPlayer) return false;
    const ok = this.moviPlayer.selectAudioTrack(trackId);
    if (ok) {
      this.audioTracks = this.audioTracks.map((t) => ({
        ...t,
        active: t.id === trackId,
      }));
      const selected = this.audioTracks.find((t) => t.id === trackId);
      if (selected) {
        this.diagnostics = {
          ...this.diagnostics,
          audioCodec: selected.codec,
          audioChannels: selected.channels,
          audioSampleRate: selected.sampleRate,
        };
      }
      // Re-attach EQ cleanly after track switch
      setTimeout(() => {
        if (this.moviPlayer) {
          this.audioGraph.attachToMoviPlayer(this.moviPlayer);
          this.audioGraph.setEq(this.eqSettings);
        }
      }, 60);
      this.emitSnapshot();
    }
    return ok;
  }

  setAudioEq(eq: AudioEqSettings): void {
    this.eqSettings = eq;
    if (this.engine === 'movi' && this.moviPlayer) {
      this.audioGraph.attachToMoviPlayer(this.moviPlayer);
    } else if (this.engine === 'native' && this.nativeVideo) {
      this.audioGraph.attachToNativeVideo(this.nativeVideo);
    }
    this.audioGraph.setEq(eq);
    this.emitSnapshot();
  }

  setSpeechBoost(boost: SpeechBoost): void {
    this.audioGraph.setSpeechBoost(boost);
  }

  setAudioDynamics(boostPct: number, loudnessMode: AudioLoudnessMode): void {
    this.volumeBoostPct = boostPct;
    this.loudnessMode = loudnessMode;
    if (this.engine === 'movi' && this.moviPlayer) {
      this.audioGraph.attachToMoviPlayer(this.moviPlayer);
    } else if (this.engine === 'native' && this.nativeVideo) {
      this.audioGraph.attachToNativeVideo(this.nativeVideo);
    }
    this.audioGraph.setAudioDynamics(boostPct, loudnessMode);
    this.emitSnapshot();
  }

  setAudioDelayMs(ms: number): void {
    this.audioDelayMs = Math.max(-2000, Math.min(2000, Math.round(ms)));
    if (this.engine === 'native' && this.nativeVideo) {
      this.audioGraph.attachToNativeVideo(this.nativeVideo);
    }
    this.audioGraph.setAudioDelayMs(this.audioDelayMs);
    this.emitSnapshot();
  }

  /* ========================== SUBTITLES & LIBASS ========================== */

  setSubtitleAppearance(next: typeof DEFAULT_SUBTITLE_APPEARANCE): void {
    const previous = this.subtitleAppearance;
    this.subtitleAppearance = next;
    if (previous.fontScalePct === next.fontScalePct && previous.position === next.position) return;
    window.clearTimeout(this.restyleTimer);
    if (!this.originalAss) return;
    this.restyleTimer = window.setTimeout(async () => {
      const raw = this.originalAss;
      if (!raw || !this.libassEnabled) return;
      await this.jassub.loadScript(styleAssDialogue(raw, this.subtitleAppearance), this.embeddedFonts,
        this.videoWidth || 1280, this.videoHeight || 720);
      if (raw !== this.originalAss) return;
      this.syncSubtitlesAtTime(this.currentTime, true);
      this.emitSnapshot();
    }, 180);
  }

  async selectSubtitleTrack(trackId: string | null, initialOffsetMs = 0): Promise<void> {
    this.originalAss = null;
    window.clearTimeout(this.restyleTimer);
    const seq = this.sessionId;
    this.activeSubtitleTrackId = trackId;
    this.subtitleDelayMs = initialOffsetMs;
    this.jassub.setDelaySeconds(initialOffsetMs / 1000);

    this.subtitleTracks = this.subtitleTracks.map((t) => ({
      ...t,
      active: t.id === trackId,
    }));

    if (!trackId) {
      this.allCues = [];
      this.activeCues = [];
      await this.jassub.clear();
      if (this.engine === 'movi' && this.moviPlayer) {
        await this.moviPlayer.selectSubtitleTrack(null).catch(() => {});
      }
      this.emitSnapshot();
      return;
    }

    const track = this.subtitleTracks.find((t) => t.id === trackId);
    if (!track) {
      this.emitSnapshot();
      return;
    }

    // Inform MoviPlayer when an embedded track is chosen
    if (this.engine === 'movi' && this.moviPlayer && track.engineTrackId !== null) {
      await this.moviPlayer.selectSubtitleTrack(track.engineTrackId).catch(() => {});
    }

    if (track.isImageBased) {
      this.allCues = [];
      this.activeCues = [];
      await this.jassub.clear();
      this.emitSnapshot();
      return;
    }

    // Resolve full cue list for transcript & basic-text fallback
    let rawContent = track.rawContent;
    let cues: TranscriptCue[] = [];

    if (rawContent) {
      cues = parseSubtitleContentToCues(
        rawContent,
        track.format === 'bitmap' ? 'text' : track.format
      );
    } else if (this.engine === 'movi' && this.moviPlayer && track.engineTrackId !== null) {
      // Fallback: ask MoviPlayer to scan the embedded subtitle stream for cues
      const scanned = await this.moviPlayer.getAllSubtitleCues().catch(() => []);
      if (seq !== this.sessionId) return;
      cues = scanned.map((c, i) => ({
        id: `cue-${i}`,
        index: i,
        start: c.start,
        end: c.end,
        text: c.text,
      }));
      if (cues.length > 0) {
        rawContent = cuesToAssScript(cues, track.label);
      }
    }

    if (seq !== this.sessionId || trackId !== this.activeSubtitleTrackId) return;
    this.allCues = cues;

    // Load into JASSUB when libass is enabled
    if (this.libassEnabled && rawContent) {
      const assScript =
        track.format === 'ass' || track.format === 'ssa' || /\[Events\]/i.test(rawContent)
          ? rawContent
          : cuesToAssScript(cues, track.label);

      const preserveTrack = track.role === 'signs' || track.role === 'forced';
      this.originalAss = preserveTrack ? null : assScript;
      await this.jassub.loadScript(
        preserveTrack ? assScript : styleAssDialogue(assScript, this.subtitleAppearance),
        this.embeddedFonts,
        this.videoWidth || 1280,
        this.videoHeight || 720
      );
      if (seq !== this.sessionId) return;
    } else {
      await this.jassub.clear();
    }

    this.syncSubtitlesAtTime(this.currentTime, true);
    this.emitSnapshot();
  }

  async addExternalSubtitleFile(file: File): Promise<MediaSubtitleTrack> {
    const content = await file.text();
    const ext = getFileExtension(file.name);
    const format: MediaSubtitleTrack['format'] =
      ext === 'ass' ? 'ass' : ext === 'ssa' ? 'ssa' : ext === 'vtt' ? 'vtt' : 'srt';
    const lang = normalizeLanguage('', file.name);
    const role = classifySubtitleRole(file.name);
    const id = `ext:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`;

    const track: MediaSubtitleTrack = {
      id,
      engineTrackId: null,
      source: 'external',
      format,
      language: lang.code,
      languageLabel: lang.label,
      title: file.name,
      label: `${file.name} (External ${format.toUpperCase()})`,
      role,
      isImageBased: false,
      active: false,
      rawContent: content,
      fileName: file.name,
    };

    this.subtitleTracks = [...this.subtitleTracks, track];
    await this.selectSubtitleTrack(track.id, 0);
    return track;
  }

  async setLibassEnabled(enabled: boolean): Promise<void> {
    this.libassEnabled = enabled;
    if (this.activeSubtitleTrackId) {
      await this.selectSubtitleTrack(this.activeSubtitleTrackId, this.subtitleDelayMs);
    } else {
      await this.jassub.clear();
      this.emitSnapshot();
    }
  }

  setSubtitleDelayMs(ms: number): void {
    this.subtitleDelayMs = Math.max(-30000, Math.min(30000, Math.round(ms)));
    this.jassub.setDelaySeconds(this.subtitleDelayMs / 1000);
    this.syncSubtitlesAtTime(this.currentTime, true);
    this.emitSnapshot();
  }

  private syncSubtitlesAtTime(mediaTimeSec: number, repaint: boolean): void {
    const delaySec = this.subtitleDelayMs / 1000;
    this.activeCues =
      this.activeSubtitleTrackId && this.allCues.length > 0
        ? getActiveCuesAtTime(this.allCues, mediaTimeSec, delaySec)
        : [];

    if (this.libassEnabled && this.jassub.getStatus() === 'libass-wasm') {
      this.jassub.renderAtTime(
        mediaTimeSec,
        this.videoWidth || 1280,
        this.videoHeight || 720,
        repaint
      );
    }
  }

  /* ========================== ANIME4K WEBGL2 & COLOR ========================== */

  async setAnime4KConfig(mode: Anime4KMode, quality: Anime4KQuality): Promise<void> {
    this.anime4kMode = mode;
    this.anime4kQuality = quality;
    await this.anime4k.configure(
      mode,
      quality,
      this.anime4kCanvas,
      () => this.getRawVideoSource(),
      this.videoWidth || 1280,
      this.videoHeight || 720,
      () => {
        if (this.engine === 'movi') return this.moviPlayer?.getRenderHealth()?.framesPresented;
        if (this.rvfcHandle !== null) return this.nativePresentedCounter;
        return this.nativeVideo?.getVideoPlaybackQuality?.().totalVideoFrames;
      },
      () => this.moviPlayer?.getCurrentTime()
    );
    this.emitSnapshot();
  }

  async setAnime4KMode(mode: Anime4KMode): Promise<void> {
    await this.setAnime4KConfig(mode, this.anime4kQuality);
  }

  setVisualColor(color: Omit<VideoColorSettings, 'preset'>, bypassCompare: boolean): void {
    this.visualColor = { ...color };
    this.bypassCompare = bypassCompare;
    this.anime4k.setColorSettings(this.visualColor, bypassCompare);
  }

  /* ========================== NATIVE PICTURE-IN-PICTURE ========================== */

  isNativePiPSupported(): boolean {
    if (typeof document === 'undefined') return false;
    const doc = document as Document & { pictureInPictureEnabled?: boolean };
    if (this.engine === 'native' && this.nativeVideo) {
      const v = this.nativeVideo as HTMLVideoElement & {
        requestPictureInPicture?: () => Promise<PictureInPictureWindow>;
        webkitSupportsPresentationMode?: (mode: string) => boolean;
      };
      return Boolean(
        (doc.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function') ||
          v.webkitSupportsPresentationMode?.('picture-in-picture')
      );
    }
    const canvas = this.getRawVideoSource();
    if (
      canvas instanceof HTMLCanvasElement &&
      doc.pictureInPictureEnabled &&
      typeof canvas.captureStream === 'function'
    ) {
      return true;
    }
    return false;
  }

  async enterNativePiP(): Promise<{ ok: boolean; note?: string }> {
    const attempt = ++this.pipAttempt;
    const source = this.getRawVideoSource();
    if (!source) return { ok: false };
    this.pipListeners?.abort();
    this.pipListeners = new AbortController();
    const { signal } = this.pipListeners;
    const video = (source instanceof HTMLVideoElement ? source : document.createElement('video')) as
      HTMLVideoElement & {
        webkitPresentationMode?: string;
        webkitSupportsPresentationMode?: (mode: string) => boolean;
        webkitSetPresentationMode?: (mode: string) => void;
      };
    const finish = () => {
      if (attempt !== this.pipAttempt) return;
      this.pipAttempt++;
      this.pipListeners?.abort();
      this.cleanupCanvasPiP();
      this.isNativePiP = false;
      this.emitSnapshot();
    };
    let timer: number | undefined;
    try {
      if (source instanceof HTMLCanvasElement) {
        // Mirror the stable decoder canvas. Changing upscalers must not freeze the PiP stream.
        this.cleanupCanvasPiP();
        this.canvasPipStream = source.captureStream(30);
        this.canvasPipVideo = video;
        video.muted = true;
        video.playsInline = true;
        video.srcObject = this.canvasPipStream;
        video.setAttribute('aria-hidden', 'true');
        video.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none';
        document.body.appendChild(video);
        await Promise.race([
          video.play(),
          new Promise<never>((_, reject) => {
            timer = window.setTimeout(() => reject(new Error('No live canvas frames')), 2000);
          }),
        ]);
        if (signal.aborted) return { ok: false };
        this.canvasPipStream?.getVideoTracks()[0]?.addEventListener('ended', finish, { signal });
      }
      video.addEventListener('leavepictureinpicture', finish, { signal });
      video.addEventListener('webkitpresentationmodechanged', () => {
        if (video.webkitPresentationMode !== 'picture-in-picture') finish();
      }, { signal });
      if (document.pictureInPictureElement !== video && video.webkitPresentationMode !== 'picture-in-picture') {
        if (document.pictureInPictureEnabled && video.requestPictureInPicture && video.readyState > 0) {
          await video.requestPictureInPicture();
        } else if (video.webkitSupportsPresentationMode?.('picture-in-picture') && video.webkitSetPresentationMode) {
          video.webkitSetPresentationMode('picture-in-picture');
        } else {
          throw new Error('Picture-in-Picture unavailable');
        }
      }
      if (signal.aborted) {
        if (document.pictureInPictureElement === video && !this.isNativePiP) {
          await document.exitPictureInPicture().catch(() => {});
        }
        return { ok: false };
      }
      this.isNativePiP = true;
      this.emitSnapshot();
      return { ok: true, note: 'Picture-in-Picture shows the original video. Styled subtitles and filters stay in this tab.' };
    } catch {
      finish();
      return { ok: false, note: 'Browser PiP unavailable. Using the in-page mini-player.' };
    } finally {
      window.clearTimeout(timer);
    }
  }

  async exitNativePiP(): Promise<void> {
    this.pipAttempt++;
    this.pipListeners?.abort();
    this.pipListeners = null;
    const video = (this.canvasPipVideo ?? this.nativeVideo) as (HTMLVideoElement & {
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
    }) | null;
    try {
      if (video && document.pictureInPictureElement === video) {
        await document.exitPictureInPicture();
      } else if (video?.webkitPresentationMode === 'picture-in-picture') {
        video.webkitSetPresentationMode?.('inline');
      }
    } catch {
      // The browser may already have closed the floating window.
    } finally {
      this.cleanupCanvasPiP();
      this.isNativePiP = false;
      this.emitSnapshot();
    }
  }

  private cleanupCanvasPiP(): void {
    if (this.canvasPipStream) {
      for (const track of this.canvasPipStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.canvasPipStream = null;
    }
    if (this.canvasPipVideo) {
      try {
        this.canvasPipVideo.pause();
        this.canvasPipVideo.srcObject = null;
        this.canvasPipVideo.remove();
      } catch {
        // ignore
      }
      this.canvasPipVideo = null;
    }
  }

  /* ========================== TEARDOWN ========================== */

  async closeSession(): Promise<void> {
    // Capture the exact timestamp & frame screenshot BEFORE tearing down the active video/canvas
    if (this.status !== 'idle' && this.status !== 'opening' && this.status !== 'error') {
      this.saveCurrentProgress(true);
    }
    this.sessionId += 1;
    this.activeAbort?.abort();
    this.activeAbort = null;
    await this.teardownCurrentEngine();
    this.currentFile = null;
    this.currentDisplayName = '';
    this.currentSourceKind = 'file';
    this.currentSourceUrl = null;
    this.playbackUrl = null;
    this.fileId = null;
    this.status = 'idle';
    this.currentTime = 0;
    this.duration = 0;
    this.bufferedRanges = [];
    this.audioTracks = [];
    this.subtitleTracks = [];
    this.chapters = [];
    this.skipCues = [];
    this.activeSubtitleTrackId = null;
    this.allCues = [];
    this.activeCues = [];
    this.temporaryPlaybackRate = null;
    this.errorMessage = null;
    this.recoveryPrompt = null;
    this.diagnostics = this.createEmptyDiagnostics();
    this.emitSnapshot();
  }

  private async teardownCurrentEngine(): Promise<void> {
    window.clearTimeout(this.restyleTimer);
    this.originalAss = null;
    if (this.uiTickTimer !== null) {
      window.clearInterval(this.uiTickTimer);
      this.uiTickTimer = null;
    }

    await this.exitNativePiP().catch(() => {});
    await this.anime4k.configure('off', this.anime4kQuality, null, () => null, 0, 0).catch(() => {});
    this.anime4kMode = 'off';
    await this.jassub.clear().catch(() => {});

    if (this.moviPlayer) {
      this.audioGraph.detachMovi();
      const old = this.moviPlayer;
      this.moviPlayer = null;
      try {
        await Promise.resolve(old.destroy());
      } catch {
        // ignore teardown errors
      }
    }

    if (this.nativeVideo) {
      if (this.rvfcHandle !== null) {
        const cancelRvfc = (this.nativeVideo as HTMLVideoElement & {
          cancelVideoFrameCallback?: (id: number) => void;
        }).cancelVideoFrameCallback;
        cancelRvfc?.call(this.nativeVideo, this.rvfcHandle);
        this.rvfcHandle = null;
      }
      this.nativeListenersCleanup?.();
      this.nativeListenersCleanup = null;
      this.nativeVideo.pause();
      this.nativeVideo.removeAttribute('src');
      this.nativeVideo.load();
    }

    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.nativePresentedCounter = 0;
  }

  private formatMediaError(err: unknown, fileName: string): string {
    const raw = err instanceof Error ? err.message : String(err ?? 'Unknown playback error');
    if (/invalid|corrupt|ebml|header|demux|open/i.test(raw)) {
      return `Could not open "${fileName}". The container header appears malformed or unsupported (${raw}).`;
    }
    if (/codec|decoder|hevc|av1|dts|truehd|ac3/i.test(raw)) {
      return `Decoder failure on "${fileName}": ${raw}`;
    }
    return `Playback failed for "${fileName}": ${raw}`;
  }

  async destroy(): Promise<void> {
    this.sessionId += 1;
    this.activeAbort?.abort();
    document.removeEventListener('visibilitychange', this.handleVisibilityOrPageHide);
    window.removeEventListener('pagehide', this.handleVisibilityOrPageHide);
    await this.teardownCurrentEngine();
    await this.jassub.destroy();
    this.audioGraph.destroy();
    this.anime4k.destroy();
  }
}

import {
  DEFAULT_THUMBNAIL_CACHE_LIMIT,
  computeThumbnailBucketStep,
  computeThumbnailDimensions,
  evictLruEntries,
  findNearestCachedThumbnail,
  quantizeThumbnailTime,
} from '../lib/seekThumbnailLogic';

export interface ThumbnailFrameResult {
  dataUrl: string;
  bucketSec: number;
  exact: boolean;
  width: number;
  height: number;
}

interface PendingScrubRequest {
  bucketSec: number;
  onFrame: (res: ThumbnailFrameResult) => void;
}

interface BackgroundSampleTask {
  bucketSec: number;
  resolve: (dataUrl: string | null) => void;
}

/**
 * Dedicated offscreen video frame sampler for SeekBar hover/touch previews and
 * Chapters dropdown thumbnails.
 *
 * Design:
 * - Uses a private, muted, permanently paused <video> pointed at a private ObjectURL
 *   of the active local File so scrubbing NEVER interrupts active playback, audio,
 *   or subtitle timing.
 * - Coalesces rapid hover/scrub requests: only the latest target timestamp is decoded
 *   once the current seek finishes.
 * - Maintains a bounded LRU JPEG frame cache (up to 96 thumbnails) for instant hits.
 * - Gracefully handles formats that native <video> cannot decode (e.g. MKV/HEVC via
 *   MoviPlayer WASM) by serving opportunistically cached live playback frames instead
 *   of throwing errors.
 */
export class SeekThumbnailSampler {
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private objectUrl: string | null = null;
  private generation = 0;

  private ready = false;
  private unsupported = false;
  private seeking = false;
  private seekTimeoutId: number | null = null;
  private thumbWidth = 192;
  private thumbHeight = 108;

  private cache = new Map<number, string>();
  private activeScrubRequest: PendingScrubRequest | null = null;
  private currentJob: {
    bucketSec: number;
    kind: 'scrub' | 'background';
    onFrame?: (res: ThumbnailFrameResult) => void;
    resolve?: (dataUrl: string | null) => void;
  } | null = null;
  private bgQueue: BackgroundSampleTask[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 192;
      this.canvas.height = 108;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    }
  }

  subscribeState(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notifyState(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }

  isSupported(): boolean {
    return !this.unsupported;
  }

  getDimensions(): { width: number; height: number } {
    return { width: this.thumbWidth, height: this.thumbHeight };
  }

  /**
   * Attaches a new local File for seek thumbnail sampling and disposes any previous source.
   */
  attachFile(file: File | null): void {
    if (!file) {
      this.resetSampler();
      return;
    }
    const url = URL.createObjectURL(file);
    this.attachMediaSource(url, true);
  }

  /**
   * Attaches a direct HTTP(S) media URL for seek thumbnail sampling (CORS permitting).
   * Adaptive manifests (.m3u8/.mpd) or CORS-restricted URLs fall back gracefully to live-frame caching.
   */
  attachUrl(url: string | null): void {
    if (!url || /\.(m3u8|mpd)(\?|$)/i.test(url)) {
      this.resetSampler();
      return;
    }
    this.attachMediaSource(url, false);
  }

  private resetSampler(): void {
    this.teardownVideo();
    this.generation += 1;
    this.cache.clear();
    this.activeScrubRequest = null;
    this.flushBgQueue(null);
    this.ready = false;
    this.unsupported = false;
    this.seeking = false;
    this.thumbWidth = 192;
    this.thumbHeight = 108;
    this.notifyState();
  }

  private attachMediaSource(url: string, ownsObjectUrl: boolean): void {
    this.teardownVideo();
    this.generation += 1;
    this.cache.clear();
    this.activeScrubRequest = null;
    this.flushBgQueue(null);
    this.ready = false;
    this.unsupported = false;
    this.seeking = false;
    this.thumbWidth = 192;
    this.thumbHeight = 108;

    if (typeof document === 'undefined') {
      if (ownsObjectUrl) URL.revokeObjectURL(url);
      this.notifyState();
      return;
    }

    const gen = this.generation;
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.setAttribute('aria-hidden', 'true');
    video.tabIndex = -1;

    this.objectUrl = ownsObjectUrl ? url : null;
    this.video = video;

    const onLoadedMetadata = () => {
      if (gen !== this.generation || this.video !== video) return;
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        const dims = computeThumbnailDimensions(video.videoWidth, video.videoHeight);
        this.thumbWidth = dims.width;
        this.thumbHeight = dims.height;
        if (this.canvas) {
          this.canvas.width = dims.width;
          this.canvas.height = dims.height;
        }
        this.ready = true;
        this.unsupported = false;
        this.notifyState();
        this.pumpQueue();
      } else {
        // Audio-only or unsupported video codec for native <video>
        this.unsupported = true;
        this.ready = false;
        this.flushBgQueue(null);
        this.notifyState();
      }
    };

    const onError = () => {
      if (gen !== this.generation || this.video !== video) return;
      this.unsupported = true;
      this.ready = false;
      this.clearSeekTimer();
      this.seeking = false;
      if (this.currentJob?.kind === 'background') {
        this.currentJob.resolve?.(null);
      }
      this.currentJob = null;
      this.flushBgQueue(null);
      this.notifyState();
    };

    const onSeeked = () => {
      if (gen !== this.generation || this.video !== video) return;
      this.clearSeekTimer();
      this.seeking = false;
      const job = this.currentJob;
      this.currentJob = null;

      let dataUrl: string | null = null;
      if (job && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        dataUrl = this.captureElementToDataUrl(video, video.videoWidth, video.videoHeight);
        if (dataUrl) {
          this.putCache(job.bucketSec, dataUrl);
        }
      }

      if (job) {
        if (job.kind === 'scrub' && dataUrl) {
          job.onFrame?.({
            dataUrl,
            bucketSec: job.bucketSec,
            exact: true,
            width: this.thumbWidth,
            height: this.thumbHeight,
          });
        } else if (job.kind === 'background') {
          job.resolve?.(dataUrl);
        }
      }

      this.pumpQueue();
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('loadeddata', onLoadedMetadata, { once: true });
    video.addEventListener('error', onError);
    video.addEventListener('seeked', onSeeked);
    video.src = url;
    video.load();
  }

  /**
   * Opportunistically stores a frame from the active video/canvas (useful on WASM
   * MKV playback where the hidden native <video> cannot decode HEVC/10-bit streams).
   */
  recordLiveFrame(
    timeSec: number,
    durationSec: number,
    sourceEl: HTMLVideoElement | HTMLCanvasElement | null
  ): void {
    if (!sourceEl || durationSec <= 0 || !Number.isFinite(timeSec)) return;
    const bucketSec = quantizeThumbnailTime(timeSec, durationSec);
    if (this.cache.has(bucketSec)) return;

    const srcW =
      sourceEl instanceof HTMLVideoElement ? sourceEl.videoWidth : sourceEl.width;
    const srcH =
      sourceEl instanceof HTMLVideoElement ? sourceEl.videoHeight : sourceEl.height;
    if (srcW <= 0 || srcH <= 0) return;

    if (!this.ready) {
      const dims = computeThumbnailDimensions(srcW, srcH);
      this.thumbWidth = dims.width;
      this.thumbHeight = dims.height;
      if (this.canvas) {
        this.canvas.width = dims.width;
        this.canvas.height = dims.height;
      }
    }

    const dataUrl = this.captureElementToDataUrl(sourceEl, srcW, srcH);
    if (dataUrl) {
      this.putCache(bucketSec, dataUrl);
    }
  }

  /**
   * Requests a thumbnail preview for `timeSec` during hover or touch scrubbing.
   * Immediately delivers exact or nearest cached frames synchronously, then schedules
   * a coalesced offscreen seek if an exact frame is not cached yet.
   */
  requestScrubFrame(
    timeSec: number,
    durationSec: number,
    onFrame: (res: ThumbnailFrameResult) => void
  ): void {
    if (durationSec <= 0 || !Number.isFinite(timeSec)) return;
    const bucketSec = quantizeThumbnailTime(timeSec, durationSec);
    const step = computeThumbnailBucketStep(durationSec);

    // 1. Instant cache check (exact or smooth neighbor)
    const cached = findNearestCachedThumbnail(this.cache, bucketSec, step * 4);
    if (cached) {
      if (cached.exact) {
        // Refresh LRU position
        this.putCache(cached.bucketSec, cached.dataUrl);
      }
      onFrame({
        dataUrl: cached.dataUrl,
        bucketSec: cached.bucketSec,
        exact: cached.exact,
        width: this.thumbWidth,
        height: this.thumbHeight,
      });
      if (cached.exact) {
        this.activeScrubRequest = null;
        return;
      }
    }

    if (this.unsupported) return;

    // 2. Coalesce rapid pointer movement into a single pending scrub request
    this.activeScrubRequest = { bucketSec, onFrame };
    this.pumpQueue();
  }

  /**
   * Requests a precise (0.1s resolution) frame decode for visual bookmark editing
   * and frame re-capture, without coarse seek-bar bucketing.
   * When `forceRefresh` is false, delivers an immediate nearest cached frame while
   * decoding the exact target timestamp so scrubbing never flickers.
   */
  requestExactFrame(
    timeSec: number,
    durationSec: number,
    onFrame: (res: ThumbnailFrameResult) => void,
    forceRefresh = false
  ): void {
    if (durationSec <= 0 || !Number.isFinite(timeSec)) return;
    const safeMax = Math.max(0, durationSec - 0.08);
    const exactSec = Math.max(0, Math.min(safeMax, Number(timeSec.toFixed(1))));

    if (forceRefresh) {
      this.cache.delete(exactSec);
    } else {
      const step = computeThumbnailBucketStep(durationSec);
      const cached = findNearestCachedThumbnail(this.cache, exactSec, Math.max(step * 4, 4));
      if (cached) {
        if (cached.exact) {
          this.putCache(cached.bucketSec, cached.dataUrl);
        }
        onFrame({
          dataUrl: cached.dataUrl,
          bucketSec: cached.bucketSec,
          exact: cached.exact,
          width: this.thumbWidth,
          height: this.thumbHeight,
        });
        if (cached.exact) {
          this.activeScrubRequest = null;
          return;
        }
      }
    }

    if (this.unsupported) return;

    this.activeScrubRequest = { bucketSec: exactSec, onFrame };
    this.pumpQueue();
  }

  /**
   * Cancels any pending hover/scrub decode when the pointer leaves the seek bar.
   */
  cancelActiveScrub(): void {
    this.activeScrubRequest = null;
  }

  /**
   * Low-priority single-timestamp capture for Chapters dropdown thumbnails.
   * Active hover scrubbing always preempts background chapter thumbnails.
   */
  sampleChapterThumbnail(timeSec: number, durationSec: number): Promise<string | null> {
    if (durationSec <= 0 || !Number.isFinite(timeSec)) {
      return Promise.resolve(null);
    }
    const bucketSec = quantizeThumbnailTime(timeSec, durationSec);
    const hit = this.cache.get(bucketSec);
    if (hit) return Promise.resolve(hit);
    if (this.unsupported) return Promise.resolve(null);

    return new Promise<string | null>((resolve) => {
      this.bgQueue.push({ bucketSec, resolve });
      this.pumpQueue();
    });
  }

  private pumpQueue(): void {
    if (this.seeking || !this.ready || this.unsupported || !this.video) return;

    // High priority: active hover / touch scrub
    if (this.activeScrubRequest) {
      const req = this.activeScrubRequest;
      this.activeScrubRequest = null;

      const hit = this.cache.get(req.bucketSec);
      if (hit) {
        req.onFrame({
          dataUrl: hit,
          bucketSec: req.bucketSec,
          exact: true,
          width: this.thumbWidth,
          height: this.thumbHeight,
        });
        this.pumpQueue();
        return;
      }

      this.startSeek({
        bucketSec: req.bucketSec,
        kind: 'scrub',
        onFrame: req.onFrame,
      });
      return;
    }

    // Low priority: chapter list thumbnails
    while (this.bgQueue.length > 0) {
      const next = this.bgQueue.shift()!;
      const hit = this.cache.get(next.bucketSec);
      if (hit) {
        next.resolve(hit);
        continue;
      }
      this.startSeek({
        bucketSec: next.bucketSec,
        kind: 'background',
        resolve: next.resolve,
      });
      return;
    }
  }

  private startSeek(job: NonNullable<SeekThumbnailSampler['currentJob']>): void {
    const video = this.video;
    if (!video) return;
    const gen = this.generation;

    this.currentJob = job;
    this.seeking = true;

    const target = Math.max(
      0,
      Math.min(
        Number.isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.05) : job.bucketSec,
        job.bucketSec
      )
    );

    // If the hidden video is already sitting at this exact timestamp with a decoded frame, capture directly
    if (Math.abs(video.currentTime - target) < 0.04 && video.readyState >= 2) {
      this.seeking = false;
      this.currentJob = null;
      const dataUrl = this.captureElementToDataUrl(video, video.videoWidth, video.videoHeight);
      if (dataUrl) this.putCache(job.bucketSec, dataUrl);
      if (job.kind === 'scrub' && dataUrl) {
        job.onFrame?.({
          dataUrl,
          bucketSec: job.bucketSec,
          exact: true,
          width: this.thumbWidth,
          height: this.thumbHeight,
        });
      } else if (job.kind === 'background') {
        job.resolve?.(dataUrl);
      }
      this.pumpQueue();
      return;
    }

    this.clearSeekTimer();
    this.seekTimeoutId = window.setTimeout(() => {
      if (gen !== this.generation) return;
      this.seeking = false;
      const timedOut = this.currentJob;
      this.currentJob = null;
      if (timedOut?.kind === 'background') {
        timedOut.resolve?.(null);
      }
      this.pumpQueue();
    }, 1400);

    try {
      video.currentTime = target;
    } catch {
      this.clearSeekTimer();
      this.seeking = false;
      this.currentJob = null;
      if (job.kind === 'background') {
        job.resolve?.(null);
      }
      this.pumpQueue();
    }
  }

  private captureElementToDataUrl(
    el: HTMLVideoElement | HTMLCanvasElement,
    srcW: number,
    srcH: number
  ): string | null {
    if (!this.canvas || !this.ctx || srcW <= 0 || srcH <= 0) return null;
    try {
      const dims = computeThumbnailDimensions(srcW, srcH);
      if (this.canvas.width !== dims.width || this.canvas.height !== dims.height) {
        this.canvas.width = dims.width;
        this.canvas.height = dims.height;
      }
      this.thumbWidth = dims.width;
      this.thumbHeight = dims.height;
      this.ctx.drawImage(el, 0, 0, dims.width, dims.height);
      return this.canvas.toDataURL('image/jpeg', 0.74);
    } catch {
      return null;
    }
  }

  private putCache(bucketSec: number, dataUrl: string): void {
    if (this.cache.has(bucketSec)) {
      this.cache.delete(bucketSec);
    }
    this.cache.set(bucketSec, dataUrl);
    evictLruEntries(this.cache, DEFAULT_THUMBNAIL_CACHE_LIMIT);
  }

  private clearSeekTimer(): void {
    if (this.seekTimeoutId !== null) {
      window.clearTimeout(this.seekTimeoutId);
      this.seekTimeoutId = null;
    }
  }

  private flushBgQueue(value: string | null): void {
    while (this.bgQueue.length > 0) {
      const task = this.bgQueue.shift();
      task?.resolve(value);
    }
  }

  private teardownVideo(): void {
    this.clearSeekTimer();
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
      this.video = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  destroy(): void {
    this.generation += 1;
    this.teardownVideo();
    this.cache.clear();
    this.activeScrubRequest = null;
    this.flushBgQueue(null);
    this.listeners.clear();
  }
}

import {
  DEFAULT_POSTER_CACHE_LIMIT,
  computePosterDimensions,
  computePosterSampleTime,
  evictPosterCacheLru,
  getEpisodePosterCacheKey,
} from '../lib/episodePosterLogic';
import type { EpisodeQueueItem } from '../types/player';

export type EpisodePosterCacheEntry =
  | { status: 'ready'; dataUrl: string }
  | { status: 'unsupported' };

interface PosterJob {
  key: string;
  file: File;
  resolve: (dataUrl: string | null) => void;
}

/**
 * Lightweight, sequential offscreen frame sampler for generating anime episode
 * thumbnail posters in `EpisodesMenu` Grid View and `UpNextOverlay`.
 *
 * Design:
 * - Processes one local `File` at a time through a single offscreen muted `<video>`
 *   and `<canvas>` so opening a 24-episode folder never spawns dozens of decoders.
 * - Seeks to a representative non-black frame (`computePosterSampleTime`), captures a
 *   crisp 16:9 JPEG (`320×180`), and immediately revokes the temporary ObjectURL.
 * - Caches results in a bounded LRU map (including `'unsupported'` negative entries so
 *   native-undecodable codecs like HEVC MKV fall back cleanly without retrying).
 * - Supports abort/cancel of queued jobs when the user switches back to List view or
 *   closes the Episodes menu.
 */
export class EpisodePosterSampler {
  private cache = new Map<string, EpisodePosterCacheEntry>();
  private inFlight = new Map<string, Promise<string | null>>();
  private queue: PosterJob[] = [];
  private processing = false;
  private generation = 0;

  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 320;
      this.canvas.height = 180;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
    }
  }

  getCached(key: string): EpisodePosterCacheEntry | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry;
  }

  /**
   * Returns a snapshot of all ready poster URLs currently cached in memory.
   */
  getReadySnapshot(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, entry] of this.cache.entries()) {
      if (entry.status === 'ready') {
        out[key] = entry.dataUrl;
      }
    }
    return out;
  }

  /**
   * Requests a poster thumbnail for a local `EpisodeQueueItem`.
   * Returns immediately if already cached; otherwise enqueues a sequential decode job.
   */
  requestPoster(ep: EpisodeQueueItem): Promise<string | null> {
    const key = getEpisodePosterCacheKey(ep);
    const cached = this.getCached(key);
    if (cached) {
      return Promise.resolve(cached.status === 'ready' ? cached.dataUrl : null);
    }

    const existing = this.inFlight.get(key);
    if (existing) return existing;

    if (typeof document === 'undefined' || !ep.file) {
      return Promise.resolve(null);
    }

    const promise = new Promise<string | null>((resolve) => {
      this.queue.push({ key, file: ep.file, resolve });
      this.pump().catch(() => {});
    });

    this.inFlight.set(key, promise);
    promise.finally(() => {
      if (this.inFlight.get(key) === promise) {
        this.inFlight.delete(key);
      }
    });

    return promise;
  }

  /**
   * Cancels pending (not yet started) poster jobs—e.g. when closing EpisodesMenu
   * or switching back to List View—while preserving already-decoded posters in cache.
   */
  cancelPending(): void {
    this.generation += 1;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      job?.resolve(null);
    }
  }

  private putCache(key: string, entry: EpisodePosterCacheEntry): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    this.cache.set(key, entry);
    evictPosterCacheLru(this.cache, DEFAULT_POSTER_CACHE_LIMIT);
  }

  private async pump(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift()!;
        const cached = this.getCached(job.key);
        if (cached) {
          job.resolve(cached.status === 'ready' ? cached.dataUrl : null);
          continue;
        }

        const genAtStart = this.generation;
        const dataUrl = await this.decodeFilePoster(job.file, genAtStart);

        if (dataUrl) {
          this.putCache(job.key, { status: 'ready', dataUrl });
          job.resolve(dataUrl);
        } else {
          // Only mark unsupported if this decode wasn't cancelled mid-flight
          if (genAtStart === this.generation) {
            this.putCache(job.key, { status: 'unsupported' });
          }
          job.resolve(null);
        }
      }
    } finally {
      this.processing = false;
      if (this.queue.length > 0) {
        this.pump().catch(() => {});
      }
    }
  }

  private decodeFilePoster(file: File, expectedGen: number): Promise<string | null> {
    if (typeof document === 'undefined' || !this.canvas || !this.ctx) {
      return Promise.resolve(null);
    }

    return new Promise<string | null>((resolve) => {
      let settled = false;
      let objectUrl: string | null = null;
      let timerId: number | null = null;
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('aria-hidden', 'true');
      video.tabIndex = -1;

      const finish = (result: string | null) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        video.removeEventListener('loadedmetadata', onLoadedMetadata);
        video.removeEventListener('loadeddata', onLoadedData);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          // Ignore teardown errors
        }
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
        }
        resolve(result);
      };

      const captureFrame = (): string | null => {
        if (!this.canvas || !this.ctx) return null;
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w <= 0 || h <= 0) return null;
        try {
          const dims = computePosterDimensions(w, h);
          if (this.canvas.width !== dims.width || this.canvas.height !== dims.height) {
            this.canvas.width = dims.width;
            this.canvas.height = dims.height;
          }
          this.ctx.drawImage(video, 0, 0, dims.width, dims.height);
          return this.canvas.toDataURL('image/jpeg', 0.76);
        } catch {
          return null;
        }
      };

      let seekTriggered = false;

      const onSeeked = () => {
        if (settled) return;
        if (expectedGen !== this.generation) {
          finish(null);
          return;
        }
        finish(captureFrame());
      };

      const triggerSeekOrCapture = () => {
        if (settled || seekTriggered) return;
        if (expectedGen !== this.generation) {
          finish(null);
          return;
        }
        if (video.videoWidth <= 0 || video.videoHeight <= 0) {
          finish(null);
          return;
        }
        seekTriggered = true;
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const target = computePosterSampleTime(dur);
        if (target <= 0.05 && video.readyState >= 2) {
          finish(captureFrame());
          return;
        }
        try {
          video.currentTime = target;
        } catch {
          finish(video.readyState >= 2 ? captureFrame() : null);
        }
      };

      const onLoadedMetadata = () => {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          triggerSeekOrCapture();
        }
      };

      const onLoadedData = () => {
        if (!seekTriggered) {
          triggerSeekOrCapture();
        }
      };

      const onError = () => finish(null);

      // Guard against stalled or unsupported containers (e.g. HEVC MKV)
      timerId = window.setTimeout(() => {
        if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
          finish(captureFrame());
        } else {
          finish(null);
        }
      }, 2800);

      video.addEventListener('loadedmetadata', onLoadedMetadata);
      video.addEventListener('loadeddata', onLoadedData);
      video.addEventListener('seeked', onSeeked);
      video.addEventListener('error', onError);

      try {
        objectUrl = URL.createObjectURL(file);
        video.src = objectUrl;
        video.load();
      } catch {
        finish(null);
      }
    });
  }

  destroy(): void {
    this.cancelPending();
    this.cache.clear();
    this.inFlight.clear();
  }
}

/** Shared module-level episode poster sampler so `EpisodesMenu` and `UpNextOverlay` reuse decoded frames cleanly. */
export const sharedEpisodePosterSampler = new EpisodePosterSampler();

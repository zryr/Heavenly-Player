import type JASSUB from 'jassub';
import type { EmbeddedFontAsset, SubtitleRenderMode } from '../types/player';

function resolveStaticAssetUrl(relativePath: string): string {
  return new URL(relativePath, document.baseURI).href;
}

/**
 * Manages a real JASSUB (libass WebAssembly) instance rendering onto an overlay canvas
 * synced cleanly to any playback clock (MoviPlayer canvas OR native <video>).
 *
 * - Resolves static WASM/JS/default.woff2 URLs relative to document.baseURI (GitHub Pages subpath safe).
 * - Injects extracted Matroska font attachments directly into libass.
 * - Uses single-thread non-SIMD fallback safely when cross-origin isolation or SIMD is unavailable.
 * - Supports signed timeOffset (positive = subtitles appear later, negative = earlier).
 */
export class JassubSubtitleEngine {
  private instance: JASSUB | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private container: HTMLElement | null = null;
  private destroyed = false;
  private delaySeconds = 0;
  private lastVideoWidth = 1280;
  private lastVideoHeight = 720;
  private loadedFonts: EmbeddedFontAsset[] = [];
  private activeScript: string | null = null;
  private status: SubtitleRenderMode = 'off';
  private lastError: string | null = null;
  private renderInFlight = false;
  private initSeq = 0;

  getStatus(): SubtitleRenderMode {
    return this.status;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  mount(container: HTMLElement): void {
    this.container = container;
    if (this.canvas && this.canvas.parentElement !== container) {
      container.innerHTML = '';
      container.appendChild(this.canvas);
    }
  }

  async loadScript(
    assContent: string,
    fonts: EmbeddedFontAsset[],
    videoWidth: number,
    videoHeight: number
  ): Promise<boolean> {
    if (this.destroyed || !this.container) return false;
    const seq = ++this.initSeq;
    this.activeScript = assContent;
    this.loadedFonts = fonts;
    this.lastVideoWidth = Math.max(2, videoWidth || 1280);
    this.lastVideoHeight = Math.max(2, videoHeight || 720);
    this.lastError = null;

    // Tear down any existing instance cleanly (OffscreenCanvas transfer requires a fresh canvas)
    await this.disposeInstance();
    if (this.destroyed || seq !== this.initSeq || !this.container) return false;

    try {
      const canvas = document.createElement('canvas');
      canvas.className = 'w-full h-full pointer-events-none block';
      canvas.width = this.lastVideoWidth;
      canvas.height = this.lastVideoHeight;
      canvas.setAttribute('data-testid', 'jassub-canvas');
      this.container.innerHTML = '';
      this.container.appendChild(canvas);
      this.canvas = canvas;

      // Clone font buffers so transfer/reuse across track switches never detaches our cached copies
      const fontBuffers = fonts.map((f) => new Uint8Array(f.data));
      const availableFonts: Record<string, string | Uint8Array> = {
        'liberation sans': resolveStaticAssetUrl('./vendor/jassub/default.woff2'),
      };
      for (const f of fonts) {
        const baseName = f.name.replace(/\.(ttf|otf|woff2?|ttc)$/i, '').toLowerCase();
        availableFonts[baseName] = new Uint8Array(f.data);
      }

      const { default: JassubCtor } = await import('jassub');
      if (this.destroyed || seq !== this.initSeq || !this.container) return false;

      const instance = new JassubCtor({
        canvas,
        subContent: assContent,
        // Note: JASSUB adds timeOffset to videoTime when rendering; to make positive delay
        // show subtitles LATER, we pass -delaySeconds so at videoTime T we render T - delay.
        timeOffset: -this.delaySeconds,
        fonts: fontBuffers,
        availableFonts,
        defaultFont: 'liberation sans',
        wasmUrl: resolveStaticAssetUrl('./vendor/jassub/jassub-worker.wasm'),
        modernWasmUrl: resolveStaticAssetUrl('./vendor/jassub/jassub-worker-modern.wasm'),
        wasmWorkerUrl: resolveStaticAssetUrl('./vendor/jassub/jassub-worker.js'),
        modernWasmWorkerUrl: resolveStaticAssetUrl('./vendor/jassub/jassub-worker-modern.js'),
        queryFonts: false,
        prescaleFactor: 1.0,
        maxRenderHeight: 1440,
      });

      await instance.ready;

      if (this.destroyed || seq !== this.initSeq) {
        await instance.destroy().catch(() => {});
        return false;
      }

      await instance.resize(true, this.lastVideoWidth, this.lastVideoHeight).catch(() => {});
      if (this.destroyed || seq !== this.initSeq) {
        await instance.destroy().catch(() => {});
        return false;
      }

      this.instance = instance;
      this.status = 'libass-wasm';
      return true;
    } catch (err) {
      if (seq !== this.initSeq) return false;
      this.lastError = err instanceof Error ? err.message : 'Failed to initialize libass WebAssembly';
      await this.disposeInstance();
      if (seq === this.initSeq) this.status = 'unavailable';
      return false;
    }
  }

  setDelaySeconds(seconds: number): void {
    this.delaySeconds = seconds;
    if (this.instance) {
      this.instance.timeOffset = -seconds;
    }
  }

  async resize(videoWidth: number, videoHeight: number): Promise<void> {
    if (!this.instance || this.status !== 'libass-wasm') return;
    const w = Math.max(2, Math.round(videoWidth || this.lastVideoWidth));
    const h = Math.max(2, Math.round(videoHeight || this.lastVideoHeight));
    this.lastVideoWidth = w;
    this.lastVideoHeight = h;
    try {
      await this.instance.resize(true, w, h);
    } catch {
      // Ignore transient resize races during teardown
    }
  }

  renderAtTime(
    mediaTimeSec: number,
    videoWidth?: number,
    videoHeight?: number,
    repaint = false
  ): void {
    if (!this.instance || this.status !== 'libass-wasm' || this.renderInFlight) return;
    const w = Math.max(2, Math.round(videoWidth || this.lastVideoWidth));
    const h = Math.max(2, Math.round(videoHeight || this.lastVideoHeight));
    this.renderInFlight = true;
    try {
      const renderPromise = this.instance.manualRender(
        {
          expectedDisplayTime: performance.now(),
          width: w,
          height: h,
          mediaTime: Math.max(0, mediaTimeSec),
        },
        repaint
      );
      Promise.resolve(renderPromise)
        .catch(() => {})
        .finally(() => {
          this.renderInFlight = false;
        });
    } catch {
      this.renderInFlight = false;
    }
  }

  async clear(): Promise<void> {
    this.initSeq += 1;
    this.activeScript = null;
    this.status = 'off';
    await this.disposeInstance();
  }

  private async disposeInstance(): Promise<void> {
    const inst = this.instance;
    this.instance = null;
    this.status = 'off';
    this.renderInFlight = false;
    const canvas = this.canvas;
    this.canvas = null;
    if (inst) {
      try {
        await inst.destroy();
      } catch {
        // Ignore teardown errors
      }
    }
    canvas?.remove();
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.initSeq += 1;
    await this.disposeInstance();
    this.container = null;
    this.loadedFonts = [];
    this.activeScript = null;
    this.status = 'off';
  }
}

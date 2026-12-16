import {
  getAnime4KShaderFiles,
  HOOK_MAIN,
  planChain,
  poolTextures,
} from '../lib/anime4kChain';
import { buildFragmentSource, parseHookPasses, type HookPass } from '../lib/mpvHooks';
import type {
  Anime4KMode,
  Anime4KQuality,
  Anime4KStatus,
  VideoColorSettings,
} from '../types/player';

export interface Anime4KStateUpdate {
  status: Anime4KStatus;
  note?: string;
  mode: Anime4KMode;
  quality: Anime4KQuality;
  passCount?: number;
  outputWidth?: number;
  outputHeight?: number;
}

const VERT_SRC = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
  gl_Position = vec4(p, 0.0, 1.0);
  v_uv = p * 0.5 + 0.5;
}`;

const PRESENT_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D FRAME_raw;
uniform bool u_color;
uniform float u_bri, u_con, u_sat, u_invGamma, u_warm;
uniform vec2 u_hue;

void main() {
  vec3 c = texture(FRAME_raw, vec2(v_uv.x, 1.0 - v_uv.y)).rgb;
  if (u_color) {
    // Warmth shift
    c += vec3(u_warm, 0.0, -u_warm);
    float y = clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    float u = (c.b - y) / 1.8556;
    float v = (c.r - y) / 1.5748;
    // Real nonlinear midtone Gamma (VLC/mpv convention) applied independently of brightness
    float Y = pow(clamp(u_con * (y - 0.5) + 0.5 + (u_bri - 1.0), 0.0, 1.0), u_invGamma);
    float U = u_sat * (u * u_hue.x + v * u_hue.y);
    float V = u_sat * (v * u_hue.x - u * u_hue.y);
    c = vec3(
      Y + 1.5748 * V,
      Y - 0.1873 * U - 0.4681 * V,
      Y + 1.8556 * U
    );
  }
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

interface TexSlot {
  tex: WebGLTexture;
  w: number;
  h: number;
}

interface CompiledPass {
  desc: string;
  program: WebGLProgram;
  inputs: Array<{
    name: string;
    tex: TexSlot;
    loc: WebGLUniformLocation | null;
    sizeLoc: WebGLUniformLocation | null;
  }>;
  output: TexSlot | null;
  fbo: WebGLFramebuffer | null;
}

const shaderTextCache = new Map<string, string>();
const parsedPassCache = new Map<string, HookPass[]>();

async function loadShaderPasses(fileName: string): Promise<HookPass[]> {
  const cached = parsedPassCache.get(fileName);
  if (cached) return cached;

  let text = shaderTextCache.get(fileName);
  if (!text) {
    const url = new URL(`./vendor/anime4k/${fileName}`, document.baseURI).href;
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`Failed to fetch shader ${fileName} (HTTP ${resp.status})`);
    }
    text = await resp.text();
    shaderTextCache.set(fileName, text);
  }

  const parsed = parseHookPasses(text);
  parsedPassCache.set(fileName, parsed);
  return parsed;
}

export function isWebGL2Supported(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    ext?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Real WebGL2 Anime4K multipass shader processor inspired by creedweb3/anime4nerd
 * running verbatim MIT-licensed bloc97/Anime4K v4 GLSL shaders for:
 *   Off, A, B, C, A+A, B+B, and C+A (with Mid-range M and High-end VL weight tiers).
 *
 * - Off by default; shaders are fetched & compiled lazily on demand.
 * - Uses `preserveDrawingBuffer: true` so the Magnifier lens and Preset thumbnails can sample live frames.
 * - Integrates nonlinear Gamma and Color adjustments into the final present pass (video-only, never subtitles).
 * - Supports instant Compare bypass and automatic fallback on GPU unavailability, context loss, or sustained slow frames.
 */
export class Anime4KWebGl2Processor {
  private gl: WebGL2RenderingContext | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private textures: TexSlot[] = [];
  private videoTex: TexSlot | null = null;
  private passes: CompiledPass[] = [];
  private presentPass: CompiledPass | null = null;
  private presentUniforms: {
    color: WebGLUniformLocation | null;
    bri: WebGLUniformLocation | null;
    con: WebGLUniformLocation | null;
    sat: WebGLUniformLocation | null;
    invGamma: WebGLUniformLocation | null;
    warm: WebGLUniformLocation | null;
    hue: WebGLUniformLocation | null;
  } | null = null;

  private mode: Anime4KMode = 'off';
  private quality: Anime4KQuality = 'mid';
  private status: Anime4KStatus = 'off';
  private note = '';
  private colorSettings: Omit<VideoColorSettings, 'preset'> = {
    brightness: 1,
    contrast: 1,
    saturation: 1,
    gamma: 1,
    warmth: 0,
    hue: 0,
  };
  private bypassCompare = false;

  private srcW = 0;
  private srcH = 0;
  private outW = 0;
  private outH = 0;
  private configSeq = 0;
  private rafId: number | null = null;
  private slowFrameStreak = 0;
  private isSoftwareRenderer = false;
  private destroyed = false;
  private onContextLostBound: ((e: Event) => void) | null = null;
  private onStatusChange: (update: Anime4KStateUpdate) => void;
  private lastGetSource: (() => HTMLVideoElement | HTMLCanvasElement | null) | null = null;

  constructor(onStatusChange: (update: Anime4KStateUpdate) => void) {
    this.onStatusChange = onStatusChange;
  }

  getStatus(): Anime4KStateUpdate {
    return {
      status: this.status,
      note: this.note,
      mode: this.mode,
      quality: this.quality,
      passCount: this.passes.length,
      outputWidth: this.outW,
      outputHeight: this.outH,
    };
  }

  setColorSettings(color: Omit<VideoColorSettings, 'preset'>, bypassCompare: boolean): void {
    this.colorSettings = { ...color };
    this.bypassCompare = bypassCompare;
    // Immediately re-present one frame when paused so sliders & Compare respond instantaneously
    if (this.status === 'active' && this.lastGetSource) {
      const src = this.lastGetSource();
      if (src) {
        this.renderSingleFrame(src, false);
      }
    }
  }

  private emit(
    status: Anime4KStatus,
    note?: string,
    extra?: { passCount?: number; outputWidth?: number; outputHeight?: number }
  ): void {
    this.status = status;
    this.note = note ?? '';
    this.onStatusChange({
      status,
      note: this.note,
      mode: this.mode,
      quality: this.quality,
      ...extra,
    });
  }

  async configure(
    mode: Anime4KMode,
    quality: Anime4KQuality,
    outputCanvas: HTMLCanvasElement | null,
    getSource: () => HTMLVideoElement | HTMLCanvasElement | null,
    nativeWidth: number,
    nativeHeight: number
  ): Promise<void> {
    const seq = ++this.configSeq;
    this.stopLoop();
    this.mode = mode;
    this.quality = quality;
    this.lastGetSource = getSource;

    if (mode === 'off' || !outputCanvas) {
      this.releaseResources();
      this.emit('off');
      return;
    }

    this.emit(
      'initializing',
      `Compiling Anime4K Mode ${mode} (${quality === 'high' ? 'High-end VL' : 'Mid-range M'})…`
    );

    try {
      const files = getAnime4KShaderFiles(mode, quality);
      const parsedPerFile = await Promise.all(files.map((f) => loadShaderPasses(f)));
      if (this.destroyed || seq !== this.configSeq) return;

      const mainPasses: HookPass[] = [];
      const deferredPasses: HookPass[] = [];
      for (const list of parsedPerFile) {
        for (const p of list) {
          if (p.hook === HOOK_MAIN) mainPasses.push(p);
          else if (p.hook === 'PREKERNEL') deferredPasses.push(p);
        }
      }
      const ordered = [...mainPasses, ...deferredPasses];

      // Reuse or acquire WebGL2 context on outputCanvas
      let gl = this.canvas === outputCanvas ? this.gl : null;
      if (!gl || gl.isContextLost()) {
        gl = outputCanvas.getContext('webgl2', {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
      }
      if (!gl) {
        this.emit(
          'unsupported',
          'WebGL2 is unavailable on this browser/device — playing native unfiltered video.'
        );
        return;
      }

      // Detect software WebGL renderer (e.g., SwiftShader) so we don't false-fallback during headless testing
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const rendererStr = debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
        : '';
      this.isSoftwareRenderer = /swiftshader|llvmpipe|software/i.test(rendererStr);

      // Clear previous pipeline resources without losing context
      this.releasePipelineObjectsOnly();

      if (this.canvas !== outputCanvas) {
        if (this.canvas && this.onContextLostBound) {
          this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
        }
        this.canvas = outputCanvas;
        this.onContextLostBound = (e: Event) => {
          e.preventDefault();
          if (!this.destroyed && this.mode !== 'off') {
            this.stopLoop();
            this.emit(
              'fallback',
              'WebGL2 context lost — reverted cleanly to unfiltered playback.'
            );
          }
        };
        outputCanvas.addEventListener('webglcontextlost', this.onContextLostBound);
      }

      this.gl = gl;

      const maxTex = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096;
      const srcW = Math.max(16, Math.min(maxTex, Math.round(nativeWidth || 1280)));
      const srcH = Math.max(16, Math.min(maxTex, Math.round(nativeHeight || 720)));
      const scale = srcW * 2 <= maxTex && srcH * 2 <= maxTex ? 2 : 1;

      const plan = planChain(ordered, srcW, srcH, scale);
      const { slotOf, slots } = poolTextures(plan);

      const finalSize = plan.sizes[plan.final];
      outputCanvas.width = finalSize.w;
      outputCanvas.height = finalSize.h;

      // Check float/half-float render target support; fall back gracefully to RGBA8 if unavailable
      const hasFloatRt =
        Boolean(gl.getExtension('EXT_color_buffer_float')) ||
        Boolean(gl.getExtension('EXT_color_buffer_half_float'));

      const makeTex = (w: number, h: number, preferHalf: boolean): TexSlot => {
        const tex = gl!.createTexture()!;
        gl!.bindTexture(gl!.TEXTURE_2D, tex);
        const internalFormat = preferHalf && hasFloatRt ? gl!.RGBA16F : gl!.RGBA8;
        gl!.texStorage2D(gl!.TEXTURE_2D, 1, internalFormat, w, h);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
        const slot = { tex, w, h };
        this.textures.push(slot);
        return slot;
      };

      const videoTex = makeTex(srcW, srcH, false);
      const slotTex: TexSlot[] = slots.map((s, idx) =>
        idx === 0 ? videoTex : makeTex(s.w, s.h, true)
      );
      const texOf = (id: number) => slotTex[slotOf[id]];

      const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERT_SRC, 'vertex');
      const compiled: CompiledPass[] = [];

      const buildPass = (
        desc: string,
        fragSrc: string,
        inputs: Array<{ name: string; tex: TexSlot }>,
        output: TexSlot | null
      ): CompiledPass => {
        const fs = this.compileShader(gl!, gl!.FRAGMENT_SHADER, fragSrc, desc);
        const program = gl!.createProgram()!;
        gl!.attachShader(program, vs);
        gl!.attachShader(program, fs);
        gl!.linkProgram(program);
        gl!.deleteShader(fs);
        if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) {
          const log = gl!.getProgramInfoLog(program) || 'Unknown link error';
          gl!.deleteProgram(program);
          throw new Error(`Shader link failed (${desc}): ${log}`);
        }

        let fbo: WebGLFramebuffer | null = null;
        if (output) {
          fbo = gl!.createFramebuffer()!;
          gl!.bindFramebuffer(gl!.FRAMEBUFFER, fbo);
          gl!.framebufferTexture2D(
            gl!.FRAMEBUFFER,
            gl!.COLOR_ATTACHMENT0,
            gl!.TEXTURE_2D,
            output.tex,
            0
          );
          const fbStatus = gl!.checkFramebufferStatus(gl!.FRAMEBUFFER);
          if (fbStatus !== gl!.FRAMEBUFFER_COMPLETE) {
            throw new Error(`Framebuffer incomplete (${fbStatus}) for ${desc}`);
          }
        }

        const boundInputs = inputs
          .map((inp) => ({
            ...inp,
            loc: gl!.getUniformLocation(program, `${inp.name}_raw`),
            sizeLoc: gl!.getUniformLocation(program, `${inp.name}_size`),
          }))
          .filter((inp) => inp.loc !== null || inp.sizeLoc !== null);

        const passObj: CompiledPass = { desc, program, inputs: boundInputs, output, fbo };
        compiled.push(passObj);
        return passObj;
      };

      for (const step of plan.steps) {
        const inputs = step.inputs.map((inp) => ({
          name: inp.name,
          tex: texOf(inp.ref),
        }));
        buildPass(
          step.pass.desc,
          buildFragmentSource(step.pass, HOOK_MAIN),
          inputs,
          texOf(step.out)
        );
      }

      const presentPass = buildPass(
        'present',
        PRESENT_FRAG_SRC,
        [{ name: 'FRAME', tex: texOf(plan.final) }],
        null
      );

      gl.deleteShader(vs);

      if (this.destroyed || seq !== this.configSeq) {
        this.releasePipelineObjectsOnly();
        return;
      }

      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

      this.vao = vao;
      this.videoTex = videoTex;
      this.passes = compiled;
      this.presentPass = presentPass;
      this.presentUniforms = {
        color: gl.getUniformLocation(presentPass.program, 'u_color'),
        bri: gl.getUniformLocation(presentPass.program, 'u_bri'),
        con: gl.getUniformLocation(presentPass.program, 'u_con'),
        sat: gl.getUniformLocation(presentPass.program, 'u_sat'),
        invGamma: gl.getUniformLocation(presentPass.program, 'u_invGamma'),
        warm: gl.getUniformLocation(presentPass.program, 'u_warm'),
        hue: gl.getUniformLocation(presentPass.program, 'u_hue'),
      };

      this.srcW = srcW;
      this.srcH = srcH;
      this.outW = finalSize.w;
      this.outH = finalSize.h;
      this.slowFrameStreak = 0;

      // Render one immediate frame so paused inspection & screenshots see processed output instantly
      const immediateSrc = getSource();
      if (immediateSrc) {
        this.renderSingleFrame(immediateSrc, false);
      }

      this.emit(
        'active',
        `Anime4K Mode ${mode} (${quality === 'high' ? 'VL' : 'M'}, ${compiled.length} passes · ${srcW}×${srcH} → ${finalSize.w}×${finalSize.h})`,
        {
          passCount: compiled.length,
          outputWidth: finalSize.w,
          outputHeight: finalSize.h,
        }
      );

      this.startLoop(getSource);
    } catch (err) {
      this.releasePipelineObjectsOnly();
      const reason = err instanceof Error ? err.message : 'Shader compilation failed';
      this.emit('fallback', `Anime4K Mode ${mode} fallback: ${reason}. Playing native video.`);
    }
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    src: string,
    label: string
  ): WebGLShader {
    const sh = gl.createShader(type)!;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'Unknown shader compile error';
      gl.deleteShader(sh);
      throw new Error(`Shader compile failed (${label}): ${log}`);
    }
    return sh;
  }

  private renderSingleFrame(
    source: HTMLVideoElement | HTMLCanvasElement,
    trackPerf: boolean
  ): boolean {
    const gl = this.gl;
    if (!gl || gl.isContextLost() || !this.videoTex || !this.canvas) return false;

    const isVideo = source instanceof HTMLVideoElement;
    const ready = isVideo
      ? source.readyState >= 2 && source.videoWidth > 0
      : source.width > 0 && source.height > 0;
    if (!ready) return false;

    const t0 = performance.now();
    try {
      gl.bindVertexArray(this.vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.videoTex.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);

      for (const pass of this.passes) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pass.fbo);
        gl.viewport(
          0,
          0,
          pass.output ? pass.output.w : this.canvas.width,
          pass.output ? pass.output.h : this.canvas.height
        );
        gl.useProgram(pass.program);

        let unit = 0;
        for (const inp of pass.inputs) {
          if (inp.loc !== null) {
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, inp.tex.tex);
            gl.uniform1i(inp.loc, unit);
            unit += 1;
          }
          if (inp.sizeLoc !== null) {
            gl.uniform2f(inp.sizeLoc, inp.tex.w, inp.tex.h);
          }
        }

        if (pass === this.presentPass && this.presentUniforms) {
          const c = this.colorSettings;
          const hasColor =
            !this.bypassCompare &&
            (Math.abs(c.brightness - 1) > 0.001 ||
              Math.abs(c.contrast - 1) > 0.001 ||
              Math.abs(c.saturation - 1) > 0.001 ||
              Math.abs(c.gamma - 1) > 0.005 ||
              Math.abs(c.warmth) > 0.1 ||
              Math.abs(c.hue) > 0.1);
          gl.uniform1i(this.presentUniforms.color, hasColor ? 1 : 0);
          if (hasColor) {
            const hueRad = (c.hue * Math.PI) / 180;
            gl.uniform1f(this.presentUniforms.bri, c.brightness);
            gl.uniform1f(this.presentUniforms.con, c.contrast);
            gl.uniform1f(this.presentUniforms.sat, c.saturation);
            gl.uniform1f(this.presentUniforms.invGamma, 1 / Math.max(0.25, c.gamma));
            gl.uniform1f(this.presentUniforms.warm, c.warmth / 300);
            gl.uniform2f(this.presentUniforms.hue, Math.cos(hueRad), Math.sin(hueRad));
          }
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      if (trackPerf && !this.isSoftwareRenderer) {
        const elapsed = performance.now() - t0;
        if (elapsed > 95) {
          this.slowFrameStreak += 1;
          if (this.slowFrameStreak >= 24) {
            this.stopLoop();
            this.releasePipelineObjectsOnly();
            this.emit(
              'fallback',
              `Sustained slow GPU frame times in Mode ${this.mode} — automatically returned to native playback.`
            );
            return false;
          }
        } else {
          this.slowFrameStreak = Math.max(0, this.slowFrameStreak - 1);
        }
      }
      return true;
    } catch (err) {
      this.stopLoop();
      this.releasePipelineObjectsOnly();
      const msg = err instanceof Error ? err.message : 'WebGL2 draw error';
      this.emit('fallback', `Anime4K stopped (${msg}) — returned to native playback.`);
      return false;
    }
  }

  private startLoop(getSource: () => HTMLVideoElement | HTMLCanvasElement | null): void {
    let lastSoftFinishedMs = performance.now();
    let lastVideoTime = -1;
    let lastCanvasDrawMs = 0;

    const tick = () => {
      if (this.destroyed || this.status !== 'active' || !this.gl) return;
      const src = getSource();
      if (src) {
        const now = performance.now();
        const softInterval = this.isSoftwareRenderer ? 450 : 0;
        const canDrawSoft = !this.isSoftwareRenderer || now - lastSoftFinishedMs >= softInterval;

        if (canDrawSoft) {
          if (src instanceof HTMLVideoElement) {
            const ct = src.currentTime;
            // Only re-run the multipass CNN chain when the decoded video timestamp actually changed
            if (Math.abs(ct - lastVideoTime) > 0.0005) {
              const isPlayingVideo = !src.paused && !src.ended;
              if (this.renderSingleFrame(src, isPlayingVideo)) {
                lastVideoTime = ct;
                lastSoftFinishedMs = performance.now();
              }
            }
          } else {
            // MoviPlayer canvas source: pace cleanly (60Hz on GPU, ~2Hz on software renderer)
            const minCanvasInterval = this.isSoftwareRenderer ? 450 : 15;
            if (now - lastCanvasDrawMs >= minCanvasInterval) {
              if (this.renderSingleFrame(src, true)) {
                lastCanvasDrawMs = performance.now();
                lastSoftFinishedMs = lastCanvasDrawMs;
              }
            }
          }
        }
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private releasePipelineObjectsOnly(): void {
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      for (const p of this.passes) {
        try {
          gl.deleteProgram(p.program);
          if (p.fbo) gl.deleteFramebuffer(p.fbo);
        } catch {
          // Ignore
        }
      }
      for (const t of this.textures) {
        try {
          gl.deleteTexture(t.tex);
        } catch {
          // Ignore
        }
      }
      if (this.vao) {
        try {
          gl.deleteVertexArray(this.vao);
        } catch {
          // Ignore
        }
      }
    }
    this.passes = [];
    this.presentPass = null;
    this.presentUniforms = null;
    this.textures = [];
    this.videoTex = null;
    this.vao = null;
  }

  private releaseResources(): void {
    this.releasePipelineObjectsOnly();
    if (this.canvas && this.onContextLostBound) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    }
    this.onContextLostBound = null;
    this.canvas = null;
    this.gl = null;
  }

  destroy(): void {
    this.destroyed = true;
    this.configSeq += 1;
    this.stopLoop();
    this.releaseResources();
    this.status = 'off';
  }
}

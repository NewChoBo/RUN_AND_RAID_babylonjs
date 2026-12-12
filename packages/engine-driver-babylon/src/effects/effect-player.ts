import type { Scene } from '@babylonjs/core/scene.js';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { EffectDraw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { GraphicsApi } from '@run-and-raid/engine-core/contract/options.ts';
import type { EffectSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import type {
  EffekseerContext,
  EffekseerEffect,
  EffekseerHandle,
  EffekseerModule,
} from './effekseer-runtime.ts';

/** Plays authored effects inside a Babylon scene. Loaded only when a stage warms an effect. */
export interface EffectPlayer {
  /** Load the files of effects frames will name. One that fails is drawn by its fallback. */
  load(specs: readonly EffectSpec[]): Promise<void>;
  /** Take an effect for this frame. False when it cannot be played: draw its fallback. */
  show(draw: EffectDraw): boolean;
  /** Bring every playing up to the frame and stop those the frame left out. */
  finish(): void;
  /** Time the last frame spent in the runtime, for measurements. */
  readonly stats: EffectStats;
  dispose(): void;
}

export interface EffectStats {
  /** Main-thread milliseconds of the last `finish` (seeks and updates) and draw. */
  updateMs: number;
  drawMs: number;
  playing: number;
  /** Restarts by seeking, since the player opened. */
  seeks: number;
  /** Why the player stopped drawing on WebGPU, when it did. */
  error?: string;
}

/** How far a playing may run ahead in one step before it is played again from its start. */
const stepLimit = 2;
/** Colour formats the WebGPU runtime can draw into (EffekseerForWeb 1.80.8). */
const webGpuColorFormats = new Set([
  'rgba8unorm',
  'bgra8unorm',
  'rgba8unorm-srgb',
  'bgra8unorm-srgb',
  'rg11b10ufloat',
]);
/** Babylon (left-handed) to Effekseer (right-handed) space: Z turns around. */
const flip = [1, 1, -1, 1];

interface Playing {
  handle: EffekseerHandle;
  effect: string;
  seed: number;
  frame: number;
}

/** Private members of Babylon's WebGPU engine the player reaches to share its device and pass. */
interface WebGpuInternals {
  _device: unknown;
  _getCurrentRenderPass(): unknown;
  _currentRenderTarget: unknown;
  _rttRenderPassWrapper: {
    colorAttachmentGPUTextures: readonly ({ format: string } | null)[];
    depthTextureFormat?: string;
  };
  _mainRenderPassWrapper: {
    colorAttachmentGPUTextures: readonly ({ format: string } | null)[];
    depthTextureFormat?: string;
  };
  currentSampleCount: number;
}

export async function createEffectPlayer(
  scene: Scene,
  runtime: string,
  api: GraphicsApi,
  debug: () => string,
): Promise<EffectPlayer> {
  const engine = scene.getEngine();
  const base = new URL(runtime, document.baseURI).href;
  const effekseer = (await import(/* @vite-ignore */ base + 'effekseer.js')) as EffekseerModule;
  const backend = api === 'webgpu' ? 'webgpu' : 'webgl';
  const gpu = engine as unknown as WebGpuInternals;
  await effekseer.initRuntime({
    backend,
    scriptPath: base + `effekseer-${backend}.js`,
    wasmPath: base + `effekseer-${backend}.wasm`,
    ...(backend === 'webgpu' && { device: gpu._device }),
  });
  // Without a canvas context, or with a page canvas, the WebGPU runtime draws to the page's
  // `#canvas`. It is given an offscreen one it never shows: it draws only into Babylon's pass.
  const spare = new OffscreenCanvas(1, 1);
  const context: EffekseerContext = await effekseer.createContext(
    backend === 'webgpu'
      ? {
          backend,
          device: gpu._device,
          canvas: spare,
          canvasContext: spare.getContext('webgpu'),
          colorFormat: 'bgra8unorm',
        }
      : {
          backend,
          graphicsContext: (engine as unknown as { _gl: WebGL2RenderingContext })._gl,
        },
  );
  // The runtime binds its own buffers and programs: Babylon forgets what it thought was bound.
  context.setRestorationOfStatesFlag?.(true);
  engine.wipeCaches(true);

  const effects = new Map<string, Promise<EffekseerEffect | undefined>>();
  const loaded = new Map<string, EffekseerEffect>();
  const playing = new Map<string, Playing>();
  const wanted = new Map<string, EffectDraw>();
  const stats: EffectStats = { updateMs: 0, drawMs: 0, playing: 0, seeks: 0 };
  let failed = false;
  // `?lookTrial=effect-stats` leaves the timings where a measuring page can read them.
  if (debug().split(',').includes('trial-effect-stats'))
    (globalThis as { effectStats?: EffectStats }).effectStats = stats;

  const view = new Float32Array(16);
  const projection = new Float32Array(16);
  const world = Matrix.Identity();
  const turn = Quaternion.Identity();
  const scale = Vector3.One();
  const at = Vector3.Zero();
  const placed = new Float32Array(16);

  /** Place a playing as the draw asks: S·W·S, so its right-handed space meets the scene's. */
  function place(handle: EffekseerHandle, draw: EffectDraw) {
    Quaternion.RotationYawPitchRollToRef(draw.yaw, draw.pitch ?? 0, draw.roll ?? 0, turn);
    scale.setAll(draw.scale ?? 1);
    at.set(draw.position.x, draw.position.y, draw.position.z);
    Matrix.ComposeToRef(scale, turn, at, world);
    for (let index = 0; index < 16; index++)
      placed[index] = world.m[index]! * flip[index >> 2]! * flip[index & 3]!;
    handle.setMatrix(placed);
    const tint = draw.tint;
    if (tint) {
      const value = parseInt(tint.color.slice(1), 16);
      handle.setAllColor(
        value >> 16,
        (value >> 8) & 255,
        value & 255,
        Math.round(tint.opacity * 255),
      );
    }
  }

  /**
   * Play the effect from its start with its seed, at frame 0. A playing begun inside an update
   * batch is not updated until the next one, so plays happen before the batch.
   */
  function start(draw: EffectDraw, effect: EffekseerEffect): Playing | undefined {
    const handle = context.play(effect, 0, 0, 0);
    if (!handle) return;
    // The seed and the place are set before the first update: it spawns from the seed, and what
    // it spawns in world space stays where the effect stood.
    handle.setRandomSeed(draw.seed);
    place(handle, draw);
    return { handle, effect: draw.effect, seed: draw.seed, frame: -1 };
  }

  function render() {
    if (failed || !playing.size) return;
    const started = performance.now();
    const v = scene.getViewMatrix().m;
    const p = scene.getProjectionMatrix().m;
    for (let index = 0; index < 16; index++) {
      view[index] = v[index]! * flip[index >> 2]! * flip[index & 3]!;
      projection[index] = p[index]! * flip[index >> 2]!;
    }
    context.setCameraMatrix(view);
    context.setProjectionMatrix(projection);
    if (backend === 'webgl') {
      // Babylon's vertex array stays bound between its draws; the runtime would bind its index
      // buffers into it. Unbind it first.
      engine.wipeCaches(true);
      context.draw();
    } else {
      const pass = gpu._currentRenderTarget
        ? gpu._rttRenderPassWrapper
        : gpu._mainRenderPassWrapper;
      const colorFormat = pass.colorAttachmentGPUTextures[0]?.format;
      // The runtime's pipelines are single-sampled and know only 8-bit and rg11b10 colour. A
      // pass it does not fit would not throw: it would spoil Babylon's whole command buffer.
      const refusal =
        gpu.currentSampleCount > 1
          ? `${gpu.currentSampleCount} samples`
          : !colorFormat || !webGpuColorFormats.has(colorFormat)
            ? `colour ${colorFormat}`
            : undefined;
      try {
        if (refusal) throw new Error(`The pass has ${refusal}`);
        context.drawToRenderPass?.(gpu._getCurrentRenderPass(), {
          colorFormat,
          depthFormat: pass.depthTextureFormat,
        });
      } catch (error) {
        // Effects fall back to their code-drawn stand-ins from the next frame.
        failed = true;
        stats.error = `${String(error)} (${effekseer.getLastWebGPUError() ?? 'no runtime error'})`;
        console.warn('Effects cannot draw into this WebGPU pass', stats.error);
      }
    }
    engine.wipeCaches(true);
    stats.drawMs = performance.now() - started;
  }

  // The scene's own pass, after its opaque and see-through meshes and before post-processing, so
  // the effect meets the scene's depth. Shadow maps and other render targets have their own ids.
  const observer = scene.onAfterRenderingGroupObservable.add((info) => {
    const camera = scene.activeCamera;
    if (info.renderingGroupId === 0 && camera && engine.currentRenderPassId === camera.renderPassId)
      render();
  });

  return {
    stats,
    async load(specs) {
      await Promise.all(
        specs.map(async (spec) => {
          const file = spec.files.find(({ format }) => format === 'effekseer');
          if (!file) return;
          let loading = effects.get(spec.id);
          if (!loading) {
            loading = context.loadEffect(file.url, file.scale ?? 1).then(
              (effect) => {
                engine.wipeCaches(true);
                loaded.set(spec.id, effect);
                return effect;
              },
              (error: unknown) => {
                console.warn('An effect could not be loaded', spec.id, error);
                return undefined;
              },
            );
            effects.set(spec.id, loading);
          }
          await loading;
        }),
      );
    },
    show(draw) {
      if (failed || !loaded.has(draw.effect)) return false;
      // Before its start there is nothing to show, and nothing stands in for it.
      if (draw.frame < 0) return true;
      wanted.set(draw.instance, draw);
      return true;
    },
    finish() {
      const started = performance.now();
      for (const [instance, held] of playing)
        if (!wanted.has(instance)) {
          held.handle.stop();
          playing.delete(instance);
        }
      // Whole frames only: the runtime spawns and moves differently in other steps, and a seek
      // (`setFrame`) runs whole frames, so playing on and seeking agree only on them.
      for (const [instance, draw] of wanted) {
        const held = playing.get(instance);
        const step = held ? Math.floor(draw.frame) - held.frame : -1;
        if (
          held &&
          held.effect === draw.effect &&
          held.seed === draw.seed &&
          step >= 0 &&
          step <= stepLimit
        )
          continue;
        // A jump back or far ahead plays again from the start: the runtime's own rewind forgets a
        // seed set after `play`.
        held?.handle.stop();
        const made = start(draw, loaded.get(draw.effect)!);
        if (made) {
          playing.set(instance, made);
          stats.seeks++;
        } else playing.delete(instance);
      }
      context.beginUpdate();
      for (const [instance, draw] of wanted) {
        const held = playing.get(instance);
        if (!held) continue;
        const frame = Math.floor(draw.frame);
        if (held.frame < 0) {
          context.updateHandle(held.handle, 0);
          if (frame > 0) held.handle.setFrame(frame);
        } else if (held.handle.exists)
          for (let next = held.frame; next < frame; next++) context.updateHandle(held.handle, 1);
        // An ended playing stays ended while the frame keeps naming it.
        held.frame = frame;
        place(held.handle, draw);
      }
      context.endUpdate();
      wanted.clear();
      stats.playing = playing.size;
      stats.updateMs = performance.now() - started;
    },
    dispose() {
      scene.onAfterRenderingGroupObservable.remove(observer);
      for (const held of playing.values()) held.handle.stop();
      playing.clear();
      for (const effect of loaded.values()) effect.release();
      loaded.clear();
      context.release();
    },
  };
}

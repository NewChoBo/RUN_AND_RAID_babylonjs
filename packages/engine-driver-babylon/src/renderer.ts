import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';
import { Engine } from '@babylonjs/core/Engines/engine.js';
import type { GraphicsApi } from '@run-and-raid/engine-core/contract/options.ts';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';

export interface RendererChoice {
  fpsLimit?: number | null;
  /** Keep the drawing buffer readable for screenshots. */
  capture: boolean;
  /**
   * The graphics interface to draw with. `auto` and `webgpu` try WebGPU first; where WebGPU
   * cannot start, both draw with WebGL.
   */
  api: GraphicsApi | 'auto';
  /**
   * Smooth the canvas's own edges. A scene drawn through a post-processing pipeline smooths its
   * edges there instead, so a battle stage leaves this off. On by default.
   */
  antialias?: boolean;
}

export async function createRenderRuntime(
  canvas: HTMLCanvasElement,
  { fpsLimit = null, capture, api, antialias = true }: RendererChoice,
) {
  const { engine, api: drawn } = await createRenderer(canvas, { api, capture, antialias });
  if (fpsLimit !== null) engine.maxFPS = fpsLimit;
  const runtime = bindRenderRuntime(
    (frame) => engine.runRenderLoop(frame),
    (frame) => engine.stopRenderLoop(frame),
    () => engine.dispose(),
  );
  /** `api` is the interface the engine draws with. */
  return { engine, runtime, api: drawn };
}

async function createRenderer(
  canvas: HTMLCanvasElement,
  { api, capture, antialias }: Required<Pick<RendererChoice, 'api' | 'capture' | 'antialias'>>,
): Promise<{ engine: AbstractEngine; api: GraphicsApi }> {
  if (api !== 'webgl') {
    try {
      const { createWebGpuRenderer } = await import('./webgpu-renderer.ts');
      return { engine: await createWebGpuRenderer(canvas, antialias), api: 'webgpu' };
    } catch (cause) {
      // Without an adapter or a device the canvas has no WebGPU context yet, so WebGL can
      // still take it. The host learns of the fallback from the stage's `api`.
      console.warn('WebGPU could not start; drawing with WebGL.', cause);
    }
  }
  const engine = new Engine(canvas, antialias, {
    alpha: false,
    stencil: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: capture,
  });
  return { engine, api: 'webgl' };
}

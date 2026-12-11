import { Engine } from '@babylonjs/core/Engines/engine.js';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';

/**
 * The graphics interface to draw with. `auto` draws with WebGPU and falls back on WebGL where
 * WebGPU cannot start; `webgpu` and `webgl` insist, and fail rather than fall back.
 */
export type GraphicsApi = 'auto' | 'webgpu' | 'webgl';

export interface RendererChoice {
  fpsLimit?: number | null;
  /** Keep the drawing buffer readable for screenshots. */
  capture: boolean;
  api: GraphicsApi;
}

/** The interface the page address asks for: `?renderer=webgpu` or `?renderer=webgl`. */
export function addressGraphicsApi(): GraphicsApi {
  const asked = new URLSearchParams(location.search).get('renderer');
  return asked === 'webgpu' || asked === 'webgl' ? asked : 'auto';
}

/** The renderer the page address asks for: `?capture=1` and `?renderer=`. */
export function addressRendererChoice(): Pick<RendererChoice, 'capture' | 'api'> {
  const params = new URLSearchParams(location.search);
  return { capture: params.get('capture') === '1', api: addressGraphicsApi() };
}

export async function createRenderRuntime(
  canvas: HTMLCanvasElement,
  { fpsLimit = null, capture, api }: RendererChoice,
) {
  const engine = await createRenderer(canvas, api, capture);
  if (fpsLimit !== null) engine.maxFPS = fpsLimit;
  const runtime = bindRenderRuntime(
    (frame) => engine.runRenderLoop(frame),
    (frame) => engine.stopRenderLoop(frame),
    () => engine.dispose(),
  );
  return { engine, runtime };
}

async function createRenderer(
  canvas: HTMLCanvasElement,
  api: GraphicsApi,
  preserveDrawingBuffer: boolean,
) {
  if (api !== 'webgl') {
    try {
      const { createWebGpuRenderer } = await import('./webgpu-renderer.ts');
      return await createWebGpuRenderer(canvas, true);
    } catch (cause) {
      if (api === 'auto') {
        // Without an adapter or a device the canvas has no WebGPU context yet, so WebGL can
        // still take it.
        console.warn('WebGPU could not start; drawing with WebGL.', cause);
      } else {
        // Keep the driver failure as the cause; startup localizes the recovery prompt.
        const error = new Error('WebGPU renderer initialization failed', { cause });
        error.name = 'WebGPUInitializationError';
        throw error;
      }
    }
  }
  return new Engine(canvas, true, {
    alpha: false,
    stencil: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer,
  });
}

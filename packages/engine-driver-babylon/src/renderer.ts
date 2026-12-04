import { Engine } from '@babylonjs/core/Engines/engine.js';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';

export interface RendererChoice {
  fpsLimit?: number | null;
  /** Keep the drawing buffer readable for screenshots. */
  capture: boolean;
  /** Draw with WebGPU, and fail rather than fall back when it cannot start. */
  webgpu: boolean;
}

/** The renderer the page address asks for: `?capture=1` and `?renderer=webgpu`. */
export function addressRendererChoice(): Pick<RendererChoice, 'capture' | 'webgpu'> {
  const params = new URLSearchParams(location.search);
  return { capture: params.get('capture') === '1', webgpu: params.get('renderer') === 'webgpu' };
}

export async function createRenderRuntime(
  canvas: HTMLCanvasElement,
  { fpsLimit = null, capture, webgpu }: RendererChoice,
) {
  const engine = await createRenderer(canvas, webgpu, capture);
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
  webgpu: boolean,
  preserveDrawingBuffer: boolean,
) {
  if (webgpu) {
    try {
      const { createWebGpuRenderer } = await import('./webgpu-renderer.ts');
      return await createWebGpuRenderer(canvas, true);
    } catch (cause) {
      // Keep the driver failure as the cause; startup localizes the recovery prompt.
      const error = new Error('WebGPU renderer initialization failed', { cause });
      error.name = 'WebGPUInitializationError';
      throw error;
    }
  }
  return new Engine(canvas, true, {
    alpha: false,
    stencil: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer,
  });
}

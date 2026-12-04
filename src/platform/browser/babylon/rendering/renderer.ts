import { Engine } from '@babylonjs/core/Engines/engine.js';
import { bindRenderRuntime } from '#engine-interface/runtime/render-loop.ts';

export async function createRenderRuntime(
  canvas: HTMLCanvasElement,
  fpsLimit: number | null = null,
  /** Keep the drawing buffer readable for screenshots. Read from the page address when omitted. */
  capture?: boolean,
) {
  const params = new URLSearchParams(location.search);
  const engine = await createRenderer(canvas, params, capture ?? params.get('capture') === '1');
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
  params: URLSearchParams,
  preserveDrawingBuffer: boolean,
) {
  if (params.get('renderer') === 'webgpu') {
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

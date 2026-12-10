import {
  createEngine,
  disposeEngine,
  renderFrame,
  setSurfaceSize,
  type EngineContext,
} from '@babylonjs/lite';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';

interface LoopOptions {
  /** Drawing-buffer pixels per CSS pixel for a canvas of this size. Read on every resize check. */
  pixelRatio: (width: number, height: number) => number;
  /** Read on every frame. */
  fpsLimit: () => number | null;
}

/** Whether this browser offers a WebGPU adapter, which Lite needs. */
export async function liteAvailable() {
  const gpu = (globalThis.navigator as Navigator & { gpu?: GPU }).gpu;
  if (!gpu) return false;
  try {
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

/** A Lite engine on the canvas, drawn by the stage's own animation loop. */
export async function createRenderRuntime(canvas: HTMLCanvasElement, options: LoopOptions) {
  const engine: EngineContext = await createEngine(canvas, { msaaSamples: 4 });
  const view = canvas.ownerDocument.defaultView ?? globalThis;
  let handle = 0;
  let previous = -Infinity;
  const runtime = bindRenderRuntime(
    (frame) => {
      const tick = (now: number) => {
        handle = view.requestAnimationFrame(tick);
        const limit = options.fpsLimit();
        if (limit && now - previous + 1 < 1000 / limit) return;
        previous = now;
        frame();
      };
      handle = view.requestAnimationFrame(tick);
    },
    () => view.cancelAnimationFrame(handle),
    () => disposeEngine(engine),
  );
  let width = 0;
  let height = 0;
  let ratio = 0;
  let last = 0;
  return {
    engine,
    runtime,
    /** Fit the drawing buffer to the canvas. False while the canvas has no size. */
    resize() {
      const { width: nextWidth, height: nextHeight } = canvas.getBoundingClientRect();
      if (!nextWidth || !nextHeight) return false;
      const nextRatio = options.pixelRatio(nextWidth, nextHeight);
      if (width !== nextWidth || height !== nextHeight || ratio !== nextRatio) {
        width = nextWidth;
        height = nextHeight;
        ratio = nextRatio;
        setSurfaceSize(engine, Math.round(width * ratio), Math.round(height * ratio));
      }
      return true;
    },
    aspect: () => width / height,
    render() {
      const now = performance.now();
      renderFrame(engine, last ? now - last : 16);
      last = now;
    },
  };
}

import { WebGLRenderer, type PerspectiveCamera, type Scene } from 'three';
import { bindRenderRuntime } from '@run-and-raid/engine-core/runtime/render-loop.ts';

interface RenderOptions {
  /**
   * Drawing-buffer pixels per CSS pixel for a canvas of this size. Read on every resize check:
   * the settings menu can change it while rendering.
   */
  pixelRatio: (width: number, height: number) => number;
  /** Read on every frame. */
  fpsLimit?: () => number | null;
  onResize?: () => void;
  preserveDrawingBuffer?: boolean;
  powerPreference?: WebGLPowerPreference;
}

export function createRenderRuntime(
  canvas: HTMLCanvasElement,
  { pixelRatio, fpsLimit, onResize, preserveDrawingBuffer, powerPreference }: RenderOptions,
) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer,
    powerPreference,
  });
  let width = 0;
  let height = 0;
  let ratio = 0;
  const runtime = bindRenderRuntime(
    (frame) => {
      let previous = -Infinity;
      renderer.setAnimationLoop((now) => {
        const limit = fpsLimit?.();
        if (limit && now - previous + 1 < 1000 / limit) return;
        previous = now;
        frame();
      });
    },
    () => renderer.setAnimationLoop(null),
    () => {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  );

  return {
    runtime,
    resize(camera: PerspectiveCamera) {
      const { width: nextWidth, height: nextHeight } = canvas.getBoundingClientRect();
      if (!nextWidth || !nextHeight) return false;
      const nextRatio = pixelRatio(nextWidth, nextHeight);
      if (width !== nextWidth || height !== nextHeight || ratio !== nextRatio) {
        width = nextWidth;
        height = nextHeight;
        ratio = nextRatio;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        onResize?.();
      }
      return true;
    },
    render: (scene: Scene, camera: PerspectiveCamera) => renderer.render(scene, camera),
  };
}

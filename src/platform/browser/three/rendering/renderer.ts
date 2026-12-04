import { WebGLRenderer, type PerspectiveCamera, type Scene } from 'three';
import type { GraphicsLevel } from '../../device/battle-settings.ts';
import { battlePixelRatio } from '../../rendering/battle-pixel-ratio.ts';
import { bindRenderRuntime } from '#engine-interface/runtime/render-loop.ts';

interface RenderOptions {
  /** Read on every resize check: the settings menu can change it while rendering. */
  quality: () => GraphicsLevel;
  fpsLimit?: number | null;
  onResize?: () => void;
  preserveDrawingBuffer?: boolean;
  powerPreference?: WebGLPowerPreference;
}

export function createRenderRuntime(
  canvas: HTMLCanvasElement,
  { quality, fpsLimit, onResize, preserveDrawingBuffer, powerPreference }: RenderOptions,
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
  const interval = fpsLimit ? 1000 / fpsLimit : 0;
  const runtime = bindRenderRuntime(
    (frame) => {
      let previous = -Infinity;
      renderer.setAnimationLoop((now) => {
        if (now - previous + 1 < interval) return;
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
      const nextRatio = battlePixelRatio(
        nextWidth,
        nextHeight,
        window.devicePixelRatio || 1,
        quality(),
      );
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

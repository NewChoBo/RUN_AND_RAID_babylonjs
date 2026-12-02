import { battlePixelRatio } from '../../rendering/battle-pixel-ratio.ts';
import type { AbstractEngine } from '@babylonjs/core';
import { graphicsQuality } from '../../device/battle-settings.ts';

/** Keep the render buffer and CSS-space picking in sync as the viewport or quality changes. */
export function observeBattleResolution(canvas: HTMLCanvasElement, engine: AbstractEngine) {
  let quality = graphicsQuality();
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const scale = 1 / battlePixelRatio(width, height, window.devicePixelRatio, quality);
    if (engine.getHardwareScalingLevel() === scale) engine.resize();
    else engine.setHardwareScalingLevel(scale); // Also resizes the drawing buffer.
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  let previousDensity = window.devicePixelRatio;
  resize();
  // Resizing clears the back buffer. Apply a menu choice on the next rendered frame.
  const frame = engine.onBeginFrameObservable.add(() => {
    if (previousDensity === window.devicePixelRatio && quality === graphicsQuality()) return;
    quality = graphicsQuality();
    previousDensity = window.devicePixelRatio;
    resize();
  });
  engine.onDisposeObservable.addOnce(() => {
    observer.disconnect();
    engine.onBeginFrameObservable.remove(frame);
  });
}

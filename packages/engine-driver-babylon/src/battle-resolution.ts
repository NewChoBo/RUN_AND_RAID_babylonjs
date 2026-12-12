import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine.js';

/**
 * Keep the render buffer and CSS-space picking in sync as the canvas or its pixel ratio changes.
 * `pixelRatio` is the drawing-buffer pixels per CSS pixel for a canvas of the given size; it is
 * read again on every frame. `refresh` applies a changed ratio at once.
 */
export function observeBattleResolution(
  canvas: HTMLCanvasElement,
  engine: AbstractEngine,
  pixelRatio: (width: number, height: number) => number,
) {
  function scale() {
    const { clientWidth: width, clientHeight: height } = canvas;
    return width && height ? 1 / pixelRatio(width, height) : undefined;
  }
  function resize() {
    const next = scale();
    if (next === undefined) return;
    if (engine.getHardwareScalingLevel() === next) engine.resize();
    else engine.setHardwareScalingLevel(next); // Also resizes the drawing buffer.
  }
  function refresh() {
    const next = scale();
    if (next !== undefined && engine.getHardwareScalingLevel() !== next) resize();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  // Resizing clears the back buffer. Apply a menu choice on the next rendered frame.
  const frame = engine.onBeginFrameObservable.add(refresh);
  engine.onDisposeObservable.addOnce(() => {
    observer.disconnect();
    engine.onBeginFrameObservable.remove(frame);
  });
  return { refresh };
}

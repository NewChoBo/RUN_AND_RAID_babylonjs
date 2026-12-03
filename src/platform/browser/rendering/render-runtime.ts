export interface RenderRuntime {
  /** Replace the active frame callback. Starting the same callback again has no effect. */
  startRendering(frame: () => void): void;
  /** Stop only if this callback is active. */
  stopRendering(frame: () => void): void;
  dispose(): void;
}

export function bindRenderRuntime(
  start: (frame: () => void) => void,
  stop: (frame: () => void) => void,
  release: () => void,
): RenderRuntime {
  let active: (() => void) | undefined;
  let disposed = false;
  return {
    startRendering(frame) {
      if (disposed || active === frame) return;
      if (active) stop(active);
      start(frame);
      active = frame;
    },
    stopRendering(frame) {
      if (active !== frame) return;
      stop(frame);
      active = undefined;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (active) stop(active);
      active = undefined;
      release();
    },
  };
}

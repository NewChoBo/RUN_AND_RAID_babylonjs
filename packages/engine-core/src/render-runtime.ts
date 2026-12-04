export interface RenderRuntime {
  /** Replace the active frame callback. Starting the same callback again has no effect. */
  startRendering(frame: () => void): void;
  /** Stop only if this callback is active. */
  stopRendering(frame: () => void): void;
  dispose(): void;
}

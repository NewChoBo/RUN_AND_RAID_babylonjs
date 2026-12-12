/**
 * The part of the Effekseer web runtime (EffekseerForWeb 1.80) the effect player calls. The
 * runtime is not bundled: the player imports `effekseer.js` from where the host serves it, and
 * that module loads its WebGL or WebGPU native module and WASM from the same place.
 */
export interface EffekseerModule {
  initRuntime(options: {
    backend: 'webgl' | 'webgpu';
    scriptPath: string;
    wasmPath: string;
    device?: unknown;
  }): Promise<void>;
  createContext(
    options:
      | { backend: 'webgl'; graphicsContext: WebGL2RenderingContext | WebGLRenderingContext }
      | {
          backend: 'webgpu';
          device: unknown;
          canvas: OffscreenCanvas;
          canvasContext: unknown;
          colorFormat?: string;
        },
  ): Promise<EffekseerContext>;
  getLastWebGPUError(): string | undefined;
}

export interface EffekseerContext {
  release(): void;
  beginUpdate(): void;
  endUpdate(): void;
  updateHandle(handle: EffekseerHandle, deltaFrames: number): void;
  draw(): void;
  drawToRenderPass?(pass: unknown, options: { colorFormat?: string; depthFormat?: string }): void;
  setRestorationOfStatesFlag?(flag: boolean): void;
  setProjectionMatrix(matrix: ArrayLike<number>): void;
  setCameraMatrix(matrix: ArrayLike<number>): void;
  loadEffect(url: string, scale: number): Promise<EffekseerEffect>;
  play(effect: EffekseerEffect, x: number, y: number, z: number): EffekseerHandle | null;
  getRestInstancesCount(): number;
  getUpdateTime(): number;
  getDrawTime(): number;
}

export interface EffekseerEffect {
  release(): void;
}

export interface EffekseerHandle {
  stop(): void;
  readonly exists: boolean;
  setFrame(frame: number): void;
  setMatrix(matrix: ArrayLike<number>): void;
  setAllColor(r: number, g: number, b: number, a: number): void;
  setRandomSeed(seed: number): void;
}

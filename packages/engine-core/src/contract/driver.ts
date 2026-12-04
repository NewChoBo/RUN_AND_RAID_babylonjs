import type { RenderRuntime } from '../render-runtime.ts';
import type { Frame } from './frame.ts';
import type { RenderOptions } from './options.ts';
import type { AssetReport } from './report.ts';
import type { ModelSpec, StageSpec } from './stage.ts';

/** The stage contract used by the survival and raid drivers and their wire messages. */
export const ENGINE_CONTRACT_VERSION = '1.0';

export interface Capabilities {
  /** `CustomDraw.key` values this driver draws itself. */
  readonly custom: readonly string[];
  /** `ModelSpec.finish.key` values this driver applies. */
  readonly finishes: readonly string[];
  /** Whether the driver samples `NodeFrame.pose`. Without it a custom draw animates the models. */
  readonly poseLayers: boolean;
  /** Whether custom draws can receive `CustomDraw.local`. */
  readonly sameProcess: boolean;
}

/** The part of an `AbortSignal` a stage uses to stop loading and release what it owns. */
export interface StageSignal {
  readonly aborted: boolean;
  throwIfAborted(): void;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/** What a stage needs before a driver is offered for it. */
export interface StageRequirements {
  /** `ModelSpec.asset` names the stage shows. */
  readonly assets: readonly string[];
}

/**
 * SDK handles for tools that work with one engine. Each driver adds its entry by module
 * augmentation.
 */
export interface EngineExtensions {}

export interface EngineStage extends RenderRuntime {
  /** Prepare models, ground and lights, and report clip lengths and model boxes. */
  load(spec: StageSpec): Promise<AssetReport>;
  /**
   * Load more models into a loaded stage. A model whose id is already loaded takes its place,
   * unless it is the same file. The report covers the models that loaded: one that could not be
   * loaded is left out, and nodes naming it are not drawn.
   */
  prepare(models: readonly ModelSpec[]): Promise<AssetReport>;
  present(frame: Frame): void;
  setOptions(options: Partial<RenderOptions>): void;
  extension<K extends keyof EngineExtensions>(key: K): EngineExtensions[K] | undefined;
}

export interface EngineDriver<Surface> {
  readonly id: string;
  readonly capabilities: Capabilities;
  available?(requirements: StageRequirements): Promise<boolean>;
  open(surface: Surface, options: RenderOptions, signal: StageSignal): Promise<EngineStage>;
}

import type { LightPattern } from '../fx.ts';
import type { RenderRuntime } from '../render-runtime.ts';
import type { Frame } from './frame.ts';
import type { JsonValue } from './json.ts';
import type { GraphicsApi, GraphicsFeature, RenderOptions } from './options.ts';
import type { AssetReport } from './report.ts';
import type { ModelSpec, StageSpec, TextureSpec } from './stage.ts';
import type { Vec3 } from '../vec3.ts';

/** The stage contract used by the survival and raid drivers and their wire messages. */
export const ENGINE_CONTRACT_VERSION = '2.5';

export interface Capabilities {
  /** `CustomDraw.key` values this driver draws itself. */
  readonly custom: readonly string[];
  /** `ModelSpec.finish.key` values this driver applies. */
  readonly finishes: readonly string[];
  /** Whether the driver samples `NodeFrame.pose`. Without it a custom draw animates the models. */
  readonly poseLayers: boolean;
  /** Whether custom draws can receive `CustomDraw.local`. */
  readonly sameProcess: boolean;
  /** The look features this driver applies. Settings show the others as unavailable. */
  readonly features: readonly GraphicsFeature[];
  /** The graphics interfaces `RenderOptions.api` may insist on. Empty when the engine chooses. */
  readonly apis: readonly GraphicsApi[];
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

/**
 * What a match will draw, so that a stage can make it ready while the loading screen shows: files
 * fetched, textures baked and shaders compiled before the first frame of play rather than the
 * first time something is cast.
 */
export interface WarmSpec {
  /** What each custom draw will be asked to draw, by its `CustomDraw.key`. */
  readonly customs?: Readonly<Record<string, JsonValue>>;
  /** Light masks that inks of the frames will use. */
  readonly lights?: readonly { readonly pattern: LightPattern; readonly roughness?: number }[];
  /** Images inks of the frames will name, loaded beside the stage's own `StageSpec.textures`. */
  readonly textures?: readonly TextureSpec[];
}

export interface EngineStage extends RenderRuntime {
  /**
   * The graphics interface the stage draws with, when the engine reports one. It can differ from
   * `RenderOptions.api` where the asked-for interface could not start.
   */
  readonly api?: GraphicsApi;
  /** Prepare models, ground and lights, and report clip lengths and model boxes. */
  load(spec: StageSpec): Promise<AssetReport>;
  /**
   * Load more models into a loaded stage. A model whose id is already loaded takes its place,
   * unless it is the same file. The report covers the models that loaded: one that could not be
   * loaded is left out, and nodes naming it are not drawn.
   */
  prepare(models: readonly ModelSpec[]): Promise<AssetReport>;
  /**
   * Make ready what a match will draw: load its files and compile what draws it. A driver without
   * it makes things as frames ask for them.
   */
  warm?(spec: WarmSpec): Promise<void>;
  present(frame: Frame): void;
  /**
   * Where points in the space of a bone of a node's model stood in the last presented frame, in
   * world space: the one thing a frame builder asks of a pose, which only the driver samples.
   * Undefined when the node or its bone is not shown. A driver that cannot reach bones, or that
   * draws in another process, leaves it out.
   */
  bonePoints?(node: number, bone: string, points: readonly Vec3[]): Vec3[] | undefined;
  setOptions(options: Partial<RenderOptions>): void;
  extension<K extends keyof EngineExtensions>(key: K): EngineExtensions[K] | undefined;
}

export interface EngineDriver<Surface> {
  readonly id: string;
  readonly capabilities: Capabilities;
  available?(requirements: StageRequirements): Promise<boolean>;
  open(surface: Surface, options: RenderOptions, signal: StageSignal): Promise<EngineStage>;
}

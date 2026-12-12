import type { LightPattern } from '../fx.ts';
import type { RenderRuntime } from '../render-runtime.ts';
import type { Frame } from './frame.ts';
import type { GraphicsApi, GraphicsFeature, RenderOptions } from './options.ts';
import type { AssetReport } from './report.ts';
import type { EffectFormat, EffectSpec, ModelSpec, StageSpec, TextureSpec } from './stage.ts';
import type { Vec3 } from '../vec3.ts';

/** The stage contract used by the survival and raid drivers and their wire messages. */
export const ENGINE_CONTRACT_VERSION = '3.2';

export interface Capabilities {
  /** `ModelSpec.finish.key` values this driver applies. */
  readonly finishes: readonly string[];
  /** Whether the driver samples `NodeFrame.pose`. */
  readonly poseLayers: boolean;
  /**
   * Whether the driver draws the parts a model carries and the paints on its surfaces
   * (`ModelSpec.parts`, `ModelSpec.paints`). Absent means it does.
   */
  readonly modelParts?: boolean;
  /** The look features this driver applies. Settings show the others as unavailable. */
  readonly features: readonly GraphicsFeature[];
  /** The graphics interfaces `RenderOptions.api` may insist on. Empty when the engine chooses. */
  readonly apis: readonly GraphicsApi[];
  /**
   * The authored effect formats the driver plays (`EffectDraw`). It may still draw an effect's
   * fallback where its graphics interface cannot play one. None when absent.
   */
  readonly effects?: readonly EffectFormat[];
}

/** The part of an `AbortSignal` a stage uses to stop loading and release what it owns. */
export interface StageSignal {
  readonly aborted: boolean;
  throwIfAborted(): void;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/** A file a stage loads: its address, and its name in engines that import assets ahead of time. */
export interface StageFile {
  readonly url: string;
  readonly asset: string;
}

/**
 * What a stage needs before a driver is offered for it, read from its `StageSpec` by
 * `runtime/stage-requirements.ts`. Every mode states its stage this way; each driver answers for
 * itself whether it can draw it (`EngineDriver.available`).
 */
export interface StageRequirements {
  /**
   * Files the stage cannot be drawn without: its models and its ground textures. Images inks
   * name are left out, since an ink without its image draws its pattern.
   */
  readonly files: readonly StageFile[];
  /** Whether frames pose the stage's models by layers (`Capabilities.poseLayers`). */
  readonly poseLayers: boolean;
  /** Whether a model carries parts or paints (`Capabilities.modelParts`). */
  readonly modelParts?: boolean;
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
  /** Light masks that inks of the frames will use. */
  readonly lights?: readonly { readonly pattern: LightPattern; readonly roughness?: number }[];
  /** Images inks of the frames will name, loaded beside the stage's own `StageSpec.textures`. */
  readonly textures?: readonly TextureSpec[];
  /** Authored effects frames will name (`EffectDraw.effect`). Experimental. */
  readonly effects?: readonly EffectSpec[];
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
   * Undefined when the node or its bone is not shown. A driver that draws in another process
   * answers from the poses its engine sent back for an earlier frame (`runtime/bone-poses.ts`),
   * so a bone it is first asked about has no answer until the engine has drawn a frame since. A
   * driver that cannot reach bones leaves it out.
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

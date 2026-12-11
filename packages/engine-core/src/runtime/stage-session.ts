import type {
  Capabilities,
  EngineDriver,
  EngineExtensions,
  StageSignal,
  WarmSpec,
} from '../contract/driver.ts';
import type { Frame } from '../contract/frame.ts';
import type { GraphicsApi, RenderOptions } from '../contract/options.ts';
import type { ActorBox, AssetReport } from '../contract/report.ts';
import type { ModelSpec, StageSpec } from '../contract/stage.ts';
import type { RenderRuntime } from '../render-runtime.ts';
import type { Vec3 } from '../vec3.ts';
import type { ProjectedViewport, ScreenPoint } from '../viewport.ts';
import { pickActorBox, type PickCandidate } from './pick.ts';
import { perspectiveViewport, type ViewRect } from './viewport.ts';

/** A loaded stage as a mode screen uses it, whichever driver draws it. */
export interface StageSession extends RenderRuntime {
  readonly driver: string;
  readonly capabilities: Capabilities;
  /** The graphics interface the stage draws with, when the engine reports one. */
  readonly api: GraphicsApi | undefined;
  readonly spec: StageSpec;
  /** What the driver measured of every model loaded so far. */
  readonly report: AssetReport;
  /** The last presented frame. */
  readonly frame: Frame | undefined;
  /**
   * Rays and projections for the last frame's camera, the stage lens and the screen rectangle.
   * Every driver draws that camera, so aim answers are the same for all of them.
   */
  readonly viewport: ProjectedViewport;
  present(frame: Frame): void;
  /** Load more models and add what the driver measured of them to `report`. */
  prepare(models: readonly ModelSpec[]): Promise<AssetReport>;
  /**
   * Make ready what a match will draw before it starts, so nothing loads or compiles the first
   * time it is cast. Resolves at once on a driver that does not warm.
   */
  warm(spec: WarmSpec): Promise<void>;
  /** Pick the nearest of `candidates` within `radius` pixels of the cursor. */
  pick<T>(
    cursor: ScreenPoint,
    radius: number,
    candidates: Iterable<PickCandidate<T>>,
    eligible: (target: T) => boolean,
  ): T | undefined;
  /** The visible nodes of the last frame as pick candidates, with the boxes their models reported. */
  nodeCandidates(): PickCandidate<number>[];
  /**
   * Where points in a bone's own space stood in the last presented frame, in world space.
   * Undefined when the driver cannot reach the bone.
   */
  bonePoints(node: number, bone: string, points: readonly Vec3[]): Vec3[] | undefined;
  setOptions(options: Partial<RenderOptions>): void;
  extension<K extends keyof EngineExtensions>(key: K): EngineExtensions[K] | undefined;
}

/** Yaw-only candidates from a frame's nodes and the boxes the driver reported for their models. */
export function frameNodeCandidates(
  frame: Frame | undefined,
  boxes: (model: string) => ActorBox | undefined,
) {
  const candidates: PickCandidate<number>[] = [];
  for (const { id, model, visible, position, yaw } of frame?.nodes ?? []) {
    const box = boxes(model);
    if (visible && box) candidates.push({ target: id, position, yaw, box });
  }
  return candidates;
}

/**
 * Open a driver on a surface and load a stage. `rect` is the surface's rectangle in the host's
 * input space; the session answers aim questions from it without asking the engine.
 */
export async function openStage<Surface>(
  driver: EngineDriver<Surface>,
  surface: Surface,
  spec: StageSpec,
  options: RenderOptions,
  signal: StageSignal,
  rect: () => ViewRect,
): Promise<StageSession> {
  signal.throwIfAborted();
  const stage = await driver.open(surface, options, signal);
  let report: AssetReport;
  try {
    signal.throwIfAborted();
    report = await stage.load(spec);
    signal.throwIfAborted();
  } catch (error) {
    stage.dispose();
    throw error;
  }
  signal.addEventListener('abort', () => stage.dispose(), { once: true });
  let shown: Frame | undefined;
  const viewport = perspectiveViewport(
    () => {
      if (!shown) throw new Error('The stage has not presented a frame');
      return shown.camera;
    },
    spec.lens,
    rect,
  );
  return {
    driver: driver.id,
    capabilities: driver.capabilities,
    api: stage.api,
    spec,
    get report() {
      return report;
    },
    get frame() {
      return shown;
    },
    viewport,
    present(frame) {
      shown = frame;
      stage.present(frame);
    },
    async prepare(models) {
      const added = await stage.prepare(models);
      report = { models: { ...report.models, ...added.models } };
      return added;
    },
    async warm(spec) {
      await stage.warm?.(spec);
    },
    pick: (cursor, radius, candidates, eligible) =>
      shown && pickActorBox(viewport.project, rect(), cursor, radius, candidates, eligible),
    nodeCandidates: () => frameNodeCandidates(shown, (model) => report.models[model]?.box),
    bonePoints: (node, bone, points) => stage.bonePoints?.(node, bone, points),
    setOptions: (next) => stage.setOptions(next),
    extension: (key) => stage.extension(key),
    startRendering: (frame) => stage.startRendering(frame),
    stopRendering: (frame) => stage.stopRendering(frame),
    dispose: () => stage.dispose(),
  };
}

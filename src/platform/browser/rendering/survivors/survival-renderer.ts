import type { CombatAim } from '#game/combat/combat-state.ts';
import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { createSurvivalAim } from '#presentation/survivors/survival-aim.ts';
import { survivalCameraLens } from '#presentation/survivors/survival-camera.ts';
import {
  createSurvivalFrames,
  type SurvivalFrame,
} from '#presentation/survivors/survival-frame.ts';
import {
  createSurvivalScene,
  survivalModels,
  survivalStageSpec,
} from '#presentation/survivors/survival-scene.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import type { BattleRenderer } from '../../device/battle-settings.ts';
import { survivalEngine } from '../battle-renderer.ts';
import { createStageOptions, type StageViewOptions } from '../stage-options.ts';
import type { SurvivalStage, SurvivalView, SurvivalViewSource } from './survival-view.ts';

/** Build the shared frame for a renderer and answer aim questions from the same frame. */
export function createSurvivalStage(
  view: SurvivalView,
  canvas: HTMLCanvasElement,
  source: SurvivalViewSource,
  reducedMotion: () => boolean,
): SurvivalStage {
  const frames = createSurvivalFrames(source, view.models);
  const rect = () => canvas.getBoundingClientRect();
  let camera: SurvivalFrame['camera'] | undefined;
  const aim = createSurvivalAim(
    perspectiveViewport(() => camera!, survivalCameraLens, rect),
    rect,
    view.models.boxes,
    view.models.monsters,
  );
  let shown: CombatAim | null = null;
  return {
    present(input) {
      const frame = frames({ ...input, aim: shown, reducedMotion: reducedMotion() });
      camera = frame.camera;
      aim.show(frame);
      view.present(frame);
    },
    showAim(next) {
      shown = next;
    },
    aimAt: aim.aimAt,
    placement: aim.placement,
    crosshair: aim.crosshair,
    pickTarget: aim.pickTarget,
    projectHealthChange: aim.projectHealthChange,
    fogOnScreen: aim.fogOnScreen,
  };
}

/** Open the survival field on a stage driver. Aim questions are answered from the shared frame. */
export async function openSurvivalStage(
  driver: EngineDriver<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  view: StageViewOptions,
  reducedMotion: () => boolean,
): Promise<{ stage: SurvivalStage; runtime: Pick<RenderRuntime, 'startRendering'> }> {
  const rect = () => canvas.getBoundingClientRect();
  const options = createStageOptions(canvas, view, reducedMotion());
  const session = await openStage(
    driver,
    canvas,
    survivalStageSpec(source.hero, source.encounter, heroModelSource(source.hero), source.map),
    options.current,
    signal,
    rect,
  );
  const scene = createSurvivalScene(source, session.report, session.capabilities);
  const models = survivalModels(session.report);
  const aim = createSurvivalAim(session.viewport, rect, models.boxes, models.monsters);
  let shown: CombatAim | null = null;
  return {
    runtime: session,
    stage: {
      present(input) {
        const { reducedMotion: still } = options.refresh(session, reducedMotion());
        const { frame, state } = scene({ ...input, aim: shown, reducedMotion: still });
        aim.show(state);
        session.present(frame);
      },
      showAim(next) {
        shown = next;
      },
      aimAt: aim.aimAt,
      placement: aim.placement,
      crosshair: aim.crosshair,
      pickTarget: aim.pickTarget,
      projectHealthChange: aim.projectHealthChange,
      fogOnScreen: aim.fogOnScreen,
    },
  };
}

/** Open the survival field on a renderer, whichever way its engine draws it. */
export async function openSurvivalRenderer(
  renderer: BattleRenderer,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  options: StageViewOptions,
  reducedMotion: () => boolean,
): Promise<{ stage: SurvivalStage; runtime: Pick<RenderRuntime, 'startRendering'> }> {
  const engine = survivalEngine(renderer);
  if (engine.driver)
    return openSurvivalStage(await engine.driver(), canvas, signal, source, options, reducedMotion);
  if (!engine.createView) throw new Error(`${renderer} cannot draw survival`);
  const view = await engine.createView(canvas, signal, source, options);
  signal.throwIfAborted();
  return { stage: createSurvivalStage(view, canvas, source, reducedMotion), runtime: view };
}

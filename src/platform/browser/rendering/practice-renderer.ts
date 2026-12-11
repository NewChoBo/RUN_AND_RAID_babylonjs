import type { CombatAim } from '#game/combat/combat-state.ts';
import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { perspectiveViewport } from '@run-and-raid/engine-core/runtime/viewport.ts';
import { createPracticeAim } from '#presentation/field/practice-aim.ts';
import { practiceCameraLens } from '#presentation/field/practice-camera.ts';
import { createPracticeFrames, type PracticeFrame } from '#presentation/field/practice-frame.ts';
import {
  createPracticeScene,
  PRACTICE_COMBAT_FX,
  practiceModels,
  practiceStageSpec,
} from '#presentation/field/practice-scene.ts';
import { combatWarmSpec } from '#presentation/combat/effects/fx-preload.ts';
import { t } from '#content/locales/locale.ts';
import { heroModelSource } from '../assets/hero-model-source.ts';
import type { BattleRenderer } from '../device/battle-settings.ts';
import { devicePreferences } from '../device/preferences.ts';
import { practiceEngine } from './battle-renderer.ts';
import { showActiveStage } from './active-stage.ts';
import { createStageOptions, type StageViewOptions } from './stage-options.ts';
import type { FieldStage } from './field-stage.ts';
import type { PracticeView, PracticeViewSource } from './practice-view.ts';

/** Build the shared frame for a renderer and answer aim questions from the same frame. */
export function createPracticeStage(
  view: PracticeView,
  canvas: HTMLCanvasElement,
  source: PracticeViewSource,
  reducedMotion: () => boolean,
): FieldStage {
  const frames = createPracticeFrames(source, view.models);
  const rect = () => canvas.getBoundingClientRect();
  let camera: PracticeFrame['camera'] | undefined;
  const aim = createPracticeAim(
    perspectiveViewport(() => camera!, practiceCameraLens, rect),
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

/** Open the practice field on a stage driver. Aim questions are answered from the shared frame. */
export async function openPracticeStage(
  driver: EngineDriver<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: PracticeViewSource,
  view: StageViewOptions,
  reducedMotion: () => boolean,
): Promise<{ stage: FieldStage; runtime: Pick<RenderRuntime, 'startRendering'> }> {
  const rect = () => canvas.getBoundingClientRect();
  const options = createStageOptions(canvas, view, reducedMotion());
  const model = heroModelSource(source.hero);
  const session = await openStage(
    driver,
    canvas,
    practiceStageSpec(source.hero, source.encounter, model, source.map, source.run?.pool),
    options.current,
    signal,
    rect,
  );
  // Everything the field's heroes and monsters cast is ready before the field is shown.
  const own = session.capabilities.custom.includes(PRACTICE_COMBAT_FX);
  await session.warm(
    combatWarmSpec(
      [
        { hero: source.hero, outfit: model.outfitId ?? null },
        ...source.combatView.combatants.map(({ hero }) => ({ hero })),
      ],
      own ? PRACTICE_COMBAT_FX : undefined,
    ),
  );
  signal.throwIfAborted();
  showActiveStage(session, signal);
  const scene = createPracticeScene(
    source,
    session.report,
    session.capabilities,
    model.outfitId,
    {
      bonePoints: session.bonePoints,
      enabled: () => devicePreferences.get().weaponTrails,
    },
    (name) => t('combat', name),
  );
  const models = practiceModels(session.report);
  const aim = createPracticeAim(session.viewport, rect, models.boxes, models.monsters);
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

/** Open the practice field on a renderer, whichever way its engine draws it. */
export async function openPracticeRenderer(
  renderer: BattleRenderer,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: PracticeViewSource,
  options: StageViewOptions,
  reducedMotion: () => boolean,
): Promise<{ stage: FieldStage; runtime: Pick<RenderRuntime, 'startRendering'> }> {
  const engine = practiceEngine(renderer);
  if (engine.driver)
    return openPracticeStage(await engine.driver(), canvas, signal, source, options, reducedMotion);
  if (!engine.createView) throw new Error(`${renderer} cannot draw the practice field`);
  const view = await engine.createView(canvas, signal, source, options);
  signal.throwIfAborted();
  return { stage: createPracticeStage(view, canvas, source, reducedMotion), runtime: view };
}

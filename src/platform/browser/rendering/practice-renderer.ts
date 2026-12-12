import type { CombatAim } from '#game/combat/combat-state.ts';
import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { createPracticeAim } from '#presentation/field/practice-aim.ts';
import type { PracticeSceneSource } from '#presentation/field/practice-frame.ts';
import {
  createPracticeScene,
  practiceModels,
  practiceStageSpec,
} from '#presentation/field/practice-scene.ts';
import { combatWarmSpec } from '#presentation/combat/effects/fx-preload.ts';
import { t } from '#content/locales/locale.ts';
import { heroModelSource } from '../assets/hero-model-source.ts';
import type { BattleRenderer } from '../device/battle-settings.ts';
import { devicePreferences } from '../device/preferences.ts';
import { stageDriver } from './battle-renderer.ts';
import { showActiveStage } from './active-stage.ts';
import { createStageOptions, type StageViewOptions } from './stage-options.ts';
import type { FieldStage } from './field-stage.ts';

/** The running practice session every practice renderer reads. */
export type PracticeViewSource = PracticeSceneSource;

/** The practice field's stage, as every renderer prepares it. */
export function practiceStage(source: PracticeViewSource) {
  const model = heroModelSource(source.hero);
  return {
    model,
    spec: practiceStageSpec(source.hero, source.encounter, model, source.map, source.run?.pool),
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
  const { model, spec } = practiceStage(source);
  const session = await openStage(driver, canvas, spec, options.current, signal, rect);
  // Everything the field's heroes and monsters cast is ready before the field is shown.
  await session.warm(
    combatWarmSpec([
      { hero: source.hero, outfit: model.outfitId ?? null },
      ...source.combatView.combatants.map(({ hero }) => ({ hero })),
    ]),
  );
  signal.throwIfAborted();
  showActiveStage(session, signal);
  const scene = createPracticeScene(
    source,
    session.report,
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

/** Open the practice field on a renderer's stage driver, for tools that drive one renderer. */
export async function openPracticeRenderer(
  renderer: BattleRenderer,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: PracticeViewSource,
  options: StageViewOptions,
  reducedMotion: () => boolean,
): Promise<{ stage: FieldStage; runtime: Pick<RenderRuntime, 'startRendering'> }> {
  const driver = await stageDriver(renderer)();
  return openPracticeStage(driver, canvas, signal, source, options, reducedMotion);
}

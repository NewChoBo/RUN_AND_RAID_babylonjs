import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { stageRequirements } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { createRaidAim } from '#presentation/raid/raid-aim.ts';
import { createRaidPresentation } from '#presentation/raid/raid-presentation.ts';
import { createRaidScene, raidStageSpec } from '#presentation/raid/raid-scene.ts';
import { combatWarmSpec, type CombatFxSeat } from '#presentation/combat/effects/fx-preload.ts';
import { t } from '#content/locales/locale.ts';
import { heroModelSource } from '../../assets/hero-model-source.ts';
import { createStageOptions, stageViewOptions } from '../stage-options.ts';
import { showActiveStage } from '../active-stage.ts';
import { devicePreferences } from '../../device/preferences.ts';

/**
 * Open the raid course on a stage driver. The course and aim answers use the same shared frames,
 * so every renderer plays the same raid.
 * `dispose` ends the stage and releases the canvas.
 */
export async function openRaidStage(
  driver: EngineDriver<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  onResize: () => void,
  loadSignal: AbortSignal,
) {
  loadSignal.throwIfAborted();
  // The course ends when its loading is cancelled or when it is disposed, whichever is first.
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort(loadSignal.reason);
  loadSignal.addEventListener('abort', cancel, { once: true });
  signal.addEventListener('abort', () => loadSignal.removeEventListener('abort', cancel), {
    once: true,
  });

  const rect = () => canvas.getBoundingClientRect();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const options = createStageOptions(canvas, stageViewOptions(), reducedMotion.matches);
  const session = await openStage(driver, canvas, raidStageSpec(), options.current, signal, rect);
  showActiveStage(session, signal);
  const scene = createRaidScene({
    model: heroModelSource,
    prepare: (models) => session.prepare(models),
    trails: {
      bonePoints: session.bonePoints,
      enabled: () => devicePreferences.get().weaponTrails,
    },
    statusName: (name) => t('combat', name),
  });
  const aim = createRaidAim(rect);
  const presentation = createRaidPresentation(
    (input, shownAim) => {
      options.refresh(session, input.reducedMotion);
      const { frame, state } = scene.frame(input, shownAim);
      aim.show(state);
      session.present(frame);
    },
    () => reducedMotion.matches,
    (input, refresh) => aim.sample(input, () => scene.aimTargets(input), refresh),
  );
  const observer = new ResizeObserver(onResize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });

  return {
    ...presentation,
    /** Load a hero's model ahead of the match. Resolves to whether it loaded. */
    prepareRunner: scene.prepare,
    /**
     * Make ready everything the match's heroes cast: effect models, sprites, masks and compiled
     * materials. Call it after their models, so those compile too.
     */
    warmMatch(seats: readonly CombatFxSeat[]) {
      return session.warm(combatWarmSpec(seats));
    },
    placement: aim.placement,
    directionPoint: aim.directionPoint,
    pickTarget: aim.pickTarget,
    projectHealthChange: aim.projectHealthChange,
    cameraPosition: () => session.frame?.camera.eye ?? { x: 0, y: 0, z: 0 },
    viewAspect() {
      const { width, height } = rect();
      return width / Math.max(1, height) || 1;
    },
    startRendering: session.startRendering,
    stopRendering: session.stopRendering,
    dispose: () => controller.abort(),
  };
}

/** The raid course a mode screen draws to and asks aim questions of. */
export type RaidStage = Awaited<ReturnType<typeof openRaidStage>>;

/** What the raid course needs of a renderer, read from its stage. */
export const raidStageRequirements = () => stageRequirements(raidStageSpec());

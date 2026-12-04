import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import { openStage } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import type { RaidAim } from '#game/raid/raid-view.ts';
import { createRaidAim } from '#presentation/raid/raid-aim.ts';
import { createRaidPresentation } from '#presentation/raid/raid-presentation.ts';
import { createRaidScene, raidStageSpec } from '#presentation/raid/raid-scene.ts';
import { heroModelSource } from '../assets/hero-model-source.ts';
import { changedOptions, stageRenderOptions, survivalViewOptions } from './survival-renderer.ts';

/**
 * Open the raid course on a stage driver. The course is built into shared frames, and aim
 * questions are answered from the frame on screen, so every renderer plays the same raid.
 * `dispose` ends the stage and releases the canvas.
 */
export async function openRaidStage(
  driver: EngineDriver<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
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
  const view = survivalViewOptions();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let options = stageRenderOptions(canvas, view, reducedMotion.matches, undefined, fpsLimit);
  const session = await openStage(
    driver,
    canvas,
    raidStageSpec(driver.capabilities),
    options,
    signal,
    rect,
  );
  const scene = createRaidScene({
    capabilities: session.capabilities,
    model: heroModelSource,
    prepare: (models) => session.prepare(models),
  });
  const aim = createRaidAim(session.viewport, rect);
  let shownAim: RaidAim | null = null;
  const presentation = createRaidPresentation(
    (input) => {
      const next = stageRenderOptions(canvas, view, input.reducedMotion, options, fpsLimit);
      const changed = changedOptions(options, next);
      if (changed) session.setOptions(changed);
      options = next;
      const { frame, state } = scene.frame(input, shownAim);
      aim.show(state);
      session.present(frame);
    },
    (next) => {
      shownAim = next;
    },
    () => reducedMotion.matches,
  );
  const observer = new ResizeObserver(onResize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });

  return {
    ...presentation,
    /** Load a hero's model ahead of the match. Resolves to whether it loaded. */
    prepareRunner: scene.prepare,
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

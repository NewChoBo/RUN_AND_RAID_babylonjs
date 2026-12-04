import type { CombatAim } from '#game/combat/combat-state.ts';
import type { EngineDriver } from '@run-and-raid/engine-core/contract/driver.ts';
import type { RenderOptions } from '@run-and-raid/engine-core/contract/options.ts';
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
import { heroModelSource } from '../assets/hero-model-source.ts';
import {
  graphicsQuality,
  graphicsStrength,
  type BattleRenderer,
} from '../device/battle-settings.ts';
import { battlePixelRatio } from './battle-pixel-ratio.ts';
import { survivalEngine } from './battle-renderer.ts';
import type {
  SurvivalStage,
  SurvivalView,
  SurvivalViewOptions,
  SurvivalViewSource,
} from './survival-view.ts';

/** Device and debug choices for a survival renderer, read from settings and the page address. */
export function survivalViewOptions(): SurvivalViewOptions {
  const params = new URLSearchParams(location.search);
  return {
    quality: graphicsQuality,
    strength: graphicsStrength,
    capture: params.get('capture') === '1',
    // ?raidLookOff=materials,ground switches look features off for comparison.
    lookOff: params.get('raidLookOff') ?? '',
    // ?renderer=webgpu asks for WebGPU where the engine has it.
    webgpu: params.get('renderer') === 'webgpu',
  };
}

/**
 * The options a stage driver draws with. Drivers never read device settings themselves: the host
 * reads them here on every frame and passes on what changed.
 */
export function stageRenderOptions(
  canvas: HTMLCanvasElement,
  { quality, strength, capture, lookOff, webgpu }: SurvivalViewOptions,
  reducedMotion: boolean,
  previous?: RenderOptions,
  fpsLimit: number | null = null,
): RenderOptions {
  const { width, height } = canvas.getBoundingClientRect();
  return {
    quality: quality(),
    strength: strength(),
    // A canvas without a size keeps its ratio until it is laid out.
    pixelRatio:
      width && height
        ? battlePixelRatio(width, height, window.devicePixelRatio || 1, quality())
        : (previous?.pixelRatio ?? 1),
    fpsLimit,
    reducedMotion,
    capture,
    debug: webgpu ? [lookOff, 'webgpu'].filter(Boolean).join(',') : lookOff,
  };
}

/** The entries of `next` that differ from `previous`. */
export function changedOptions(previous: RenderOptions, next: RenderOptions) {
  const changed: Partial<Record<keyof RenderOptions, unknown>> = {};
  let any = false;
  for (const key of Object.keys(next) as (keyof RenderOptions)[]) {
    if (previous[key] === next[key]) continue;
    changed[key] = next[key];
    any = true;
  }
  return any ? (changed as Partial<RenderOptions>) : undefined;
}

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
    pickTarget: aim.pickTarget,
    projectHealthChange: aim.projectHealthChange,
  };
}

/** Open the survival field on a stage driver. Aim questions are answered from the shared frame. */
export async function openSurvivalStage(
  driver: EngineDriver<HTMLCanvasElement>,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  view: SurvivalViewOptions,
  reducedMotion: () => boolean,
): Promise<{ stage: SurvivalStage; runtime: Pick<RenderRuntime, 'startRendering'> }> {
  const rect = () => canvas.getBoundingClientRect();
  let options = stageRenderOptions(canvas, view, reducedMotion());
  const session = await openStage(
    driver,
    canvas,
    survivalStageSpec(source.hero, source.encounter, heroModelSource(source.hero)),
    options,
    signal,
    rect,
  );
  const scene = createSurvivalScene(source, session.report, session.capabilities);
  const aim = createSurvivalAim(session.viewport, rect, survivalModels(session.report).boxes);
  let shown: CombatAim | null = null;
  return {
    runtime: session,
    stage: {
      present(input) {
        const next = stageRenderOptions(canvas, view, reducedMotion(), options);
        const changed = changedOptions(options, next);
        if (changed) session.setOptions(changed);
        options = next;
        const { frame, state } = scene({
          ...input,
          aim: shown,
          reducedMotion: options.reducedMotion,
        });
        aim.show(state);
        session.present(frame);
      },
      showAim(next) {
        shown = next;
      },
      aimAt: aim.aimAt,
      placement: aim.placement,
      pickTarget: aim.pickTarget,
      projectHealthChange: aim.projectHealthChange,
    },
  };
}

/** Open the survival field on a renderer, whichever way its engine draws it. */
export async function openSurvivalRenderer(
  renderer: BattleRenderer,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  options: SurvivalViewOptions,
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

export function createSurvivalRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  label: string,
) {
  let current:
    | {
        renderer: BattleRenderer;
        stage: SurvivalStage;
        canvas: HTMLCanvasElement;
        controller: AbortController;
      }
    | undefined;
  let pending: AbortController | undefined;
  signal.addEventListener(
    'abort',
    () => {
      pending?.abort();
      current?.controller.abort();
      current = undefined;
    },
    { once: true },
  );
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const options = survivalViewOptions();

  return {
    get renderer() {
      return current?.renderer;
    },
    get stage() {
      return current?.stage;
    },
    focus() {
      current?.canvas.focus({ preventScroll: true });
    },
    async switchTo(
      renderer: BattleRenderer,
      prepare: (stage: SurvivalStage) => void,
      frame: (stage: SurvivalStage) => void,
    ) {
      signal.throwIfAborted();
      if (renderer === current?.renderer) return;
      if (pending) throw new Error('A survival renderer is already loading');
      const controller = new AbortController();
      pending = controller;
      const canvas = surface.ownerDocument.createElement('canvas');
      canvas.tabIndex = 0;
      canvas.setAttribute('aria-label', label);
      canvas.style.visibility = 'hidden';
      surface.append(canvas);
      controller.signal.addEventListener('abort', () => canvas.remove(), { once: true });
      try {
        const { stage, runtime } = await openSurvivalRenderer(
          renderer,
          canvas,
          controller.signal,
          source,
          options,
          () => reducedMotion.matches,
        );
        controller.signal.throwIfAborted();
        prepare(stage);
        runtime.startRendering(() => {
          if (current?.stage === stage) frame(stage);
        });
        const previous = current;
        current = { renderer, stage, canvas, controller };
        canvas.style.removeProperty('visibility');
        previous?.controller.abort();
      } catch (error) {
        controller.abort();
        throw error;
      } finally {
        pending = undefined;
      }
    },
  };
}

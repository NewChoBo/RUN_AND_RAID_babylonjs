import type { CombatAim } from '#game/combat/combat-state.ts';
import { perspectiveViewport } from '#engine-interface/runtime/viewport.ts';
import { createSurvivalAim } from '#presentation/survivors/survival-aim.ts';
import { survivalCameraLens } from '#presentation/survivors/survival-camera.ts';
import {
  createSurvivalFrames,
  type SurvivalFrame,
} from '#presentation/survivors/survival-frame.ts';
import {
  graphicsQuality,
  graphicsStrength,
  type BattleRenderer,
} from '../device/battle-settings.ts';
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
  };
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
        const view = await survivalEngine(renderer).createView(
          canvas,
          controller.signal,
          source,
          options,
        );
        controller.signal.throwIfAborted();
        const stage = createSurvivalStage(view, canvas, source, () => reducedMotion.matches);
        prepare(stage);
        view.startRendering(() => {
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

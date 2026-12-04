import type { BattleRenderer } from '../device/battle-settings.ts';
import { stageViewOptions } from './stage-options.ts';
import { openSurvivalRenderer } from './survival-renderer.ts';
import type { SurvivalStage, SurvivalViewSource } from './survival-view.ts';

/**
 * The canvas of the survival field. It opens a renderer on a new canvas and swaps it in once it
 * has drawn, so the field can change renderers during a session.
 */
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
  const options = stageViewOptions();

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

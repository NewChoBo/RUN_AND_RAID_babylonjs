import type { BattleRenderer } from '../device/battle-settings.ts';
import { battleRendererAdapter } from './battle-renderer.ts';
import type { SurvivalView, SurvivalViewSource } from './survival-view.ts';

export function createSurvivalRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  source: SurvivalViewSource,
  label: string,
) {
  let current:
    | {
        renderer: BattleRenderer;
        view: SurvivalView;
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

  return {
    get view() {
      return current?.view;
    },
    focus() {
      current?.canvas.focus({ preventScroll: true });
    },
    async switchTo(
      renderer: BattleRenderer,
      prepare: (view: SurvivalView) => void,
      frame: (view: SurvivalView) => void,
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
        const { createSurvivalView } = battleRendererAdapter(renderer);
        const view = await createSurvivalView(canvas, controller.signal, source);
        controller.signal.throwIfAborted();
        prepare(view);
        view.startRendering(() => {
          if (current?.view === view) frame(view);
        });
        const previous = current;
        current = { renderer, view, canvas, controller };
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

import { battleRenderer, type BattleRenderer } from '../../device/battle-settings.ts';
import { fallbackRenderer, survivalRenderers } from '../battle-renderer.ts';
import { stageViewOptions } from '../stage-options.ts';
import { openSurvivalRenderer } from './survival-renderer.ts';
import type { SurvivalStage, SurvivalViewSource } from './survival-view.ts';

/**
 * The canvas of the survival field. It opens a renderer on a new canvas and swaps it in once it
 * has drawn, so the field can change renderers during a session. It also knows which renderers
 * can draw the session and which one to start on.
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
  let offered: readonly BattleRenderer[] = ['babylon', 'three'];

  type Draw = (stage: SurvivalStage) => void;
  async function switchTo(renderer: BattleRenderer, prepare: Draw, frame: Draw) {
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
  }

  return {
    /** The renderers that can draw this session. */
    get offered() {
      return offered;
    },
    get renderer() {
      return current?.renderer;
    },
    get stage() {
      return current?.stage;
    },
    focus() {
      current?.canvas.focus({ preventScroll: true });
    },
    /**
     * Open the renderer the player chose. A renderer that cannot draw this session, is not built
     * or fails to start leaves the session on the fallback renderer.
     */
    async open(prepare: Draw, frame: Draw) {
      offered = await survivalRenderers(source.hero, source.encounter);
      const preferred = battleRenderer();
      if (!offered.includes(preferred)) return switchTo(fallbackRenderer, prepare, frame);
      try {
        await switchTo(preferred, prepare, frame);
      } catch (error) {
        if (signal.aborted || preferred === fallbackRenderer) throw error;
        console.warn('Falling back to Babylon.js', error);
        await switchTo(fallbackRenderer, prepare, frame);
      }
    },
    /** Change renderers. `prepare` draws the first frame, and `frame` every one after it. */
    switchTo,
  };
}

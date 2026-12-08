import { battleRenderer, type BattleRenderer } from '../device/battle-settings.ts';
import { fallbackRenderer } from './battle-renderer.ts';
import { stageViewOptions, type StageViewOptions } from './stage-options.ts';
import type { FieldStage } from './field-stage.ts';
import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';

export function createFieldRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  label: string,
  available: () => Promise<readonly BattleRenderer[]> | readonly BattleRenderer[],
  openRenderer: (
    renderer: BattleRenderer,
    canvas: HTMLCanvasElement,
    signal: AbortSignal,
    options: StageViewOptions,
    reducedMotion: () => boolean,
  ) => Promise<{ stage: FieldStage; runtime: Pick<RenderRuntime, 'startRendering'> }>,
) {
  let current:
    | {
        renderer: BattleRenderer;
        stage: FieldStage;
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

  type Draw = (stage: FieldStage) => void;
  async function switchTo(renderer: BattleRenderer, prepare: Draw, frame: Draw) {
    signal.throwIfAborted();
    if (renderer === current?.renderer) return;
    if (pending) throw new Error('A field renderer is already loading');
    const controller = new AbortController();
    pending = controller;
    const canvas = surface.ownerDocument.createElement('canvas');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', label);
    canvas.style.visibility = 'hidden';
    surface.append(canvas);
    controller.signal.addEventListener('abort', () => canvas.remove(), { once: true });
    try {
      const { stage, runtime } = await openRenderer(
        renderer,
        canvas,
        controller.signal,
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
      offered = await available();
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

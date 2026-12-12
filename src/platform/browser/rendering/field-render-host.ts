import type { EngineDriver, StageRequirements } from '@run-and-raid/engine-core/contract/driver.ts';
import { battleRenderer, type BattleRenderer } from '../device/battle-settings.ts';
import {
  fallbackRenderer,
  rendererComesUp,
  stageDriver,
  stageRenderers,
} from './battle-renderer.ts';
import { stageViewOptions, type StageViewOptions } from './stage-options.ts';
import type { FieldStage } from './field-stage.ts';
import type { RenderRuntime } from '@run-and-raid/engine-core/render-runtime.ts';

/**
 * A playable field on whichever renderer the player chose. A mode states what its stage needs
 * and how to open it on a stage driver; the renderers come from the shared list
 * (`battle-renderer.ts`), and a mode never names one.
 */
export function createFieldRenderHost(
  surface: HTMLElement,
  signal: AbortSignal,
  label: string,
  requirements: () => StageRequirements,
  openStage: (
    driver: EngineDriver<HTMLCanvasElement>,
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
  /** The look for the player's renderer while the session waits on the fallback one. */
  let watch: AbortController | undefined;
  signal.addEventListener(
    'abort',
    () => {
      watch?.abort();
      pending?.abort();
      current?.controller.abort();
      current = undefined;
    },
    { once: true },
  );
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const options = stageViewOptions();
  let offered: readonly BattleRenderer[] = [fallbackRenderer];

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
      const driver = await stageDriver(renderer)();
      controller.signal.throwIfAborted();
      const { stage, runtime } = await openStage(
        driver,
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
      // A renderer chosen meanwhile ends the wait for another.
      watch?.abort();
    } catch (error) {
      controller.abort();
      throw error;
    } finally {
      pending = undefined;
    }
  }

  type Change = (renderer: BattleRenderer) => Promise<void>;
  /**
   * Switch to `renderer` with `change` once it can draw the session, if the session still waits
   * on the fallback renderer and the player still prefers it then.
   */
  async function switchWhenUp(renderer: BattleRenderer, needs: StageRequirements, change: Change) {
    watch?.abort();
    const looking = new AbortController();
    watch = looking;
    try {
      if (!(await rendererComesUp(renderer, needs, looking.signal))) return;
      offered = await stageRenderers(needs);
      const waiting = current?.renderer === fallbackRenderer && !pending;
      if (looking.signal.aborted || !waiting || battleRenderer() !== renderer) return;
      await change(renderer);
    } catch (error) {
      if (!signal.aborted) console.warn('The renderer that came up did not start', error);
    } finally {
      if (watch === looking) watch = undefined;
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
     * or fails to start leaves the session on the fallback renderer, and the session moves to it
     * with `change` when it comes up later, as a desktop host that is still starting does.
     */
    async open(
      prepare: Draw,
      frame: Draw,
      change: Change = (renderer) => switchTo(renderer, prepare, frame),
    ) {
      const needs = requirements();
      offered = await stageRenderers(needs);
      const preferred = battleRenderer();
      if (offered.includes(preferred))
        try {
          return await switchTo(preferred, prepare, frame);
        } catch (error) {
          if (signal.aborted || preferred === fallbackRenderer) throw error;
          console.warn('Falling back to Babylon.js', error);
        }
      await switchTo(fallbackRenderer, prepare, frame);
      if (preferred !== fallbackRenderer) void switchWhenUp(preferred, needs, change);
    },
    /** Change renderers. `prepare` draws the first frame, and `frame` every one after it. */
    switchTo,
  };
}

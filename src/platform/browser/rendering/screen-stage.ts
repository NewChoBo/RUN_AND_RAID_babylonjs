import type { Frame } from '@run-and-raid/engine-core/contract/frame.ts';
import type { StageSpec } from '@run-and-raid/engine-core/contract/stage.ts';
import { stageRequirements } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { openStage, type StageSession } from '@run-and-raid/engine-core/runtime/stage-session.ts';
import { battleRenderer, type BattleRenderer } from '../device/battle-settings.ts';
import { fallbackRenderer, stageDriver, stageRenderer } from './battle-renderer.ts';
import { createStageOptions, stageViewOptions } from './stage-options.ts';

/** A stage a screen outside a match draws, such as an editor or a preview. */
export interface ScreenStage {
  readonly session: StageSession;
  readonly canvas: HTMLCanvasElement;
  /** The renderer picked for the stage, which may have fallen back to another to draw it. */
  readonly picked: BattleRenderer;
  /** Draw a frame with the device settings as they stand now. */
  present(frame: Frame): void;
}

/** The renderer a screen's stage would be drawn on, for a stage that needs what `needs` lists. */
export const screenRenderer = (needs: StageSpec) =>
  stageRenderer(battleRenderer(), stageRequirements(needs));

/**
 * Open a screen's stage on the renderer the player chose, in a canvas made inside `surface`. A
 * renderer that cannot draw what `needs` lists, or fails to start, leaves the screen on the
 * fallback renderer. `needs` is the stage the screen may grow into, when it loads models later
 * with `prepare`; `spec` is what it loads now. The canvas goes when `signal` aborts.
 */
export async function openScreenStage(
  surface: HTMLElement,
  spec: StageSpec,
  signal: AbortSignal,
  needs: StageSpec = spec,
): Promise<ScreenStage> {
  const picked = await screenRenderer(needs);
  signal.throwIfAborted();
  try {
    return await openOn(picked, picked, surface, spec, signal);
  } catch (error) {
    if (signal.aborted || picked === fallbackRenderer) throw error;
    console.warn('Falling back to the fallback renderer', error);
    return openOn(fallbackRenderer, picked, surface, spec, signal);
  }
}

async function openOn(
  renderer: BattleRenderer,
  picked: BattleRenderer,
  surface: HTMLElement,
  spec: StageSpec,
  signal: AbortSignal,
): Promise<ScreenStage> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, { once: true });
  const canvas = surface.ownerDocument.createElement('canvas');
  surface.append(canvas);
  controller.signal.addEventListener(
    'abort',
    () => {
      signal.removeEventListener('abort', stop);
      canvas.remove();
    },
    { once: true },
  );
  try {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const options = createStageOptions(canvas, stageViewOptions(), reducedMotion.matches);
    const driver = await stageDriver(renderer)();
    const session = await openStage(driver, canvas, spec, options.current, controller.signal, () =>
      canvas.getBoundingClientRect(),
    );
    return {
      session,
      canvas,
      picked,
      present(frame) {
        options.refresh(session, reducedMotion.matches);
        session.present(frame);
      },
    };
  } catch (error) {
    controller.abort();
    throw error;
  }
}

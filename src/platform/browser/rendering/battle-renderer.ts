import type { StageRequirements } from '@run-and-raid/engine-core/contract/driver.ts';
import { NO_STAGE_REQUIREMENTS } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import { babylonBattleEngine } from '../babylon/battle-engine.ts';
import { babylonLiteBattleEngine } from '../babylon-lite/battle-engine.ts';
import { battleRenderers, type BattleRenderer } from '../device/battle-settings.ts';
import { unityBattleEngine } from '../unity/battle-engine.ts';
import { unrealBattleEngine } from '../unreal/battle-engine.ts';
import type { BattleEngine } from './battle-engine.ts';
import { whenAvailable } from './renderer-watch.ts';

/** Every renderer and its engine: the one list a mode's stage is drawn from. */
const engines: Readonly<Record<BattleRenderer, BattleEngine>> = {
  babylon: babylonBattleEngine,
  'babylon-lite': babylonLiteBattleEngine,
  unity: unityBattleEngine,
  unreal: unrealBattleEngine,
};

/** The renderer every mode and every browser can fall back on. */
export const fallbackRenderer = 'babylon' satisfies BattleRenderer;

/** Whether a renderer can draw a stage with these requirements here. */
async function canDraw(renderer: BattleRenderer, requirements: StageRequirements) {
  const { available } = engines[renderer];
  try {
    return !available || (await available(requirements));
  } catch {
    return false;
  }
}

/**
 * The renderers that can draw a stage with these requirements here, in settings order. Every mode
 * asks this of the stage it builds; the fallback renderer is always among them.
 */
export async function stageRenderers(requirements: StageRequirements) {
  const offered = await Promise.all(
    battleRenderers.map(async (renderer) =>
      renderer === fallbackRenderer || (await canDraw(renderer, requirements))
        ? renderer
        : undefined,
    ),
  );
  return offered.filter((renderer) => renderer !== undefined);
}

/** The renderer that draws a stage: the preferred one when it can, the fallback otherwise. */
export async function stageRenderer(preferred: BattleRenderer, requirements: StageRequirements) {
  return preferred === fallbackRenderer || (await canDraw(preferred, requirements))
    ? preferred
    : fallbackRenderer;
}

/**
 * Resolves to true once a renderer that could not draw a stage here can, looking again every few
 * seconds for a bounded time, as a desktop host that is still starting comes up. Resolves to false
 * when it never does or `signal` aborts.
 */
export const rendererComesUp = (
  renderer: BattleRenderer,
  requirements: StageRequirements,
  signal: AbortSignal,
) => whenAvailable(() => canDraw(renderer, requirements), signal);

/** The stage driver of a renderer, loaded on first use. */
export function stageDriver(renderer: BattleRenderer) {
  return engines[renderer].driver;
}

/** The renderers this browser can run at all, for the settings screen outside a match. */
export const renderersHere = () => stageRenderers(NO_STAGE_REQUIREMENTS);

/** A renderer's name on the settings screen. */
export const rendererLabel = (renderer: BattleRenderer) => engines[renderer].label;

/** What the settings screen can offer on a renderer, known before the renderer loads. */
export function rendererGraphics(renderer: BattleRenderer) {
  return engines[renderer].graphics;
}

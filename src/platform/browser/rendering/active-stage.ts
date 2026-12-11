import type { GraphicsApi } from '@run-and-raid/engine-core/contract/options.ts';
import { battleRenderers, type BattleRenderer } from '../device/battle-settings.ts';

/** The battle stage on screen: what draws it, for the settings menu. */
export interface ActiveStage {
  readonly renderer: BattleRenderer;
  /** The graphics interface it draws with, when the engine reports one. */
  readonly api: GraphicsApi | undefined;
}

let active: ActiveStage | undefined;
/** The interface each renderer last drew with, kept after its stage closes. */
const drawn = new Map<BattleRenderer, GraphicsApi>();
const listeners = new Set<(stage: ActiveStage | undefined) => void>();

function announce() {
  for (const apply of listeners) apply(active);
}

/** The battle stage on screen, if one is. */
export const activeStage = () => active;

/** The graphics interface a renderer last drew with in this session, if it reported one. */
export const drawnApi = (renderer: BattleRenderer) => drawn.get(renderer);

/** Calls `apply` at once and whenever a stage opens or closes. Returns how to stop. */
export function observeActiveStage(apply: (stage: ActiveStage | undefined) => void) {
  apply(active);
  listeners.add(apply);
  return () => listeners.delete(apply);
}

/**
 * Record a stage as on screen until `signal` aborts. `driver` is the stage driver's id; a driver
 * that is not one of the battle renderers is not recorded.
 */
export function showActiveStage(
  { driver, api }: { driver: string; api: GraphicsApi | undefined },
  signal: AbortSignal,
) {
  const renderer = battleRenderers.find((value) => value === driver);
  if (!renderer || signal.aborted) return;
  const stage: ActiveStage = { renderer, api };
  if (api) drawn.set(renderer, api);
  active = stage;
  announce();
  signal.addEventListener(
    'abort',
    () => {
      if (active !== stage) return;
      active = undefined;
      announce();
    },
    { once: true },
  );
}

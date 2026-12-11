import { babylonBattleEngine } from '../babylon/battle-engine.ts';
import { babylonLiteBattleEngine } from '../babylon-lite/battle-engine.ts';
import { battleRenderers, type BattleRenderer } from '../device/battle-settings.ts';
import { unityBattleEngine } from '../unity/battle-engine.ts';
import type { BattleEngine } from './battle-engine.ts';

const engines: Readonly<Record<BattleRenderer, BattleEngine>> = {
  babylon: babylonBattleEngine,
  'babylon-lite': babylonLiteBattleEngine,
  unity: unityBattleEngine,
};

/** The renderer every mode and every browser can fall back on. */
export const fallbackRenderer = 'babylon' satisfies BattleRenderer;

export function practiceEngine(renderer: BattleRenderer) {
  const engine = engines[renderer].practice;
  if (!engine) throw new Error(`${renderer} does not support the practice field`);
  return engine;
}

export async function practiceRenderers(hero: string, encounter: string) {
  const available = await Promise.all(
    battleRenderers.map(async (renderer) => {
      const engine = engines[renderer].practice;
      if (!engine) return undefined;
      if (engine.supports && !(await engine.supports(hero, encounter))) return undefined;
      return renderer;
    }),
  );
  return available.filter((renderer) => renderer !== undefined);
}

/** What the settings screen can offer on a renderer, known before the renderer loads. */
export function rendererGraphics(renderer: BattleRenderer) {
  return engines[renderer].graphics;
}

export function fieldStageDriver(renderer: BattleRenderer) {
  return engines[renderer].fieldDriver;
}

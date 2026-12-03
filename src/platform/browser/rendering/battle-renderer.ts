import { babylonBattleEngine } from '../babylon/battle-engine.ts';
import { battleRenderers, type BattleRenderer } from '../device/battle-settings.ts';
import { threeBattleEngine } from '../three/battle-engine.ts';
import { unityBattleEngine } from '../unity/battle-engine.ts';
import type { BattleEngine } from './battle-engine.ts';

const engines: Readonly<Record<BattleRenderer, BattleEngine>> = {
  babylon: babylonBattleEngine,
  three: threeBattleEngine,
  unity: unityBattleEngine,
};

export function raidEngine(preferred: BattleRenderer) {
  const openRaidCourse = engines[preferred].openRaidCourse;
  return openRaidCourse
    ? { renderer: preferred, openRaidCourse }
    : { renderer: 'babylon' as const, openRaidCourse: babylonBattleEngine.openRaidCourse };
}

export function survivalEngine(renderer: BattleRenderer) {
  const engine = engines[renderer].survival;
  if (!engine) throw new Error(`${renderer} does not support survival`);
  return engine;
}

export async function survivalRenderers(hero: string, encounter: string) {
  const available = await Promise.all(
    battleRenderers.map(async (renderer) => {
      const engine = engines[renderer].survival;
      if (!engine) return undefined;
      if (engine.supports && !(await engine.supports(hero, encounter))) return undefined;
      return renderer;
    }),
  );
  return available.filter((renderer) => renderer !== undefined);
}

import { babylonBattleEngine } from '../babylon/battle-engine.ts';
import { battleRenderers, type BattleRenderer } from '../device/battle-settings.ts';
import { threeBattleEngine } from '../three/battle-engine.ts';
import { unityBattleEngine } from '../unity/battle-engine.ts';
import type { BattleEngine } from './battle-engine.ts';
import type { RaidStage } from './raid/raid-stage.ts';

const engines: Readonly<Record<BattleRenderer, BattleEngine>> = {
  babylon: babylonBattleEngine,
  three: threeBattleEngine,
  unity: unityBattleEngine,
};

type OpenRaidStage = (
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
  onResize: () => void,
  signal: AbortSignal,
) => Promise<RaidStage>;

/** The renderer every mode and every browser can fall back on. */
export const fallbackRenderer = 'babylon' satisfies BattleRenderer;

const raidStages = new Map<BattleRenderer, OpenRaidStage>();

/** Opens the raid on a renderer's stage driver. One opener for each renderer that has a driver. */
function raidStageOpener(renderer: BattleRenderer) {
  const driver = engines[renderer].raid?.driver;
  if (!driver || raidStages.has(renderer)) return raidStages.get(renderer);
  const open: OpenRaidStage = async (canvas, fpsLimit, onResize, signal) => {
    const [{ openRaidStage }, stage] = await Promise.all([
      import('./raid/raid-stage.ts'),
      driver(),
    ]);
    return openRaidStage(stage, canvas, fpsLimit, onResize, signal);
  };
  raidStages.set(renderer, open);
  return open;
}

/** How to open the raid course on a renderer, or on Babylon when it cannot draw the raid. */
export function raidEngine(preferred: BattleRenderer) {
  const openRaidStage = raidStageOpener(preferred);
  return openRaidStage
    ? { renderer: preferred, openRaidStage }
    : { renderer: fallbackRenderer, openRaidStage: raidStageOpener(fallbackRenderer)! };
}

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

export function fieldStageDriver(renderer: BattleRenderer) {
  return engines[renderer].fieldDriver;
}

import type { BattleRenderer } from '../../device/battle-settings.ts';
import type { LoadStageDriver } from '../battle-engine.ts';
import { fallbackRenderer, fieldStageDriver } from '../battle-renderer.ts';
import type { RaidStage } from './raid-stage.ts';

type OpenRaidStage = (
  canvas: HTMLCanvasElement,
  fpsLimit: number | null,
  onResize: () => void,
  signal: AbortSignal,
) => Promise<RaidStage>;

/** The stage driver the raid opens on each renderer. A renderer without one cannot draw it. */
const raidDrivers: Partial<Record<BattleRenderer, LoadStageDriver>> = {
  babylon: async () => (await import('../../babylon/raid/raid-driver.ts')).babylonRaidDriver,
  // Three draws the course from the scene's fallback draws on its plain stage.
  three: fieldStageDriver('three'),
  // Lite draws the course from the fallback draws too, on WebGPU only.
  'babylon-lite': fieldStageDriver('babylon-lite'),
};

const raidStages = new Map<BattleRenderer, OpenRaidStage>();

/** Opens the raid on a renderer's stage driver. One opener for each renderer that has a driver. */
function raidStageOpener(renderer: BattleRenderer) {
  const driver = raidDrivers[renderer];
  if (!driver || raidStages.has(renderer)) return raidStages.get(renderer);
  const open: OpenRaidStage = async (canvas, fpsLimit, onResize, signal) => {
    const [{ openRaidStage }, stage] = await Promise.all([import('./raid-stage.ts'), driver()]);
    // A renderer this browser cannot run leaves the untouched canvas to the fallback.
    if (
      renderer !== fallbackRenderer &&
      stage.available &&
      !(await stage.available({ assets: [] }))
    )
      return raidStageOpener(fallbackRenderer)!(canvas, fpsLimit, onResize, signal);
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

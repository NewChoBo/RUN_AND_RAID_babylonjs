import type { BattleRenderer } from '../../device/battle-settings.ts';
import { stageDriver, stageRenderer } from '../battle-renderer.ts';

/**
 * How to open the raid course: on the renderer the player chose when it can draw the course, as
 * the shared renderer list answers for the course's stage, and on the fallback renderer otherwise.
 * The course's code loads with it.
 */
export async function raidEngine(preferred: BattleRenderer) {
  const { openRaidStage, raidStageRequirements } = await import('./raid-stage.ts');
  const renderer = await stageRenderer(preferred, raidStageRequirements());
  const driver = stageDriver(renderer);
  return {
    renderer,
    openRaidStage: async (canvas: HTMLCanvasElement, onResize: () => void, signal: AbortSignal) =>
      openRaidStage(await driver(), canvas, onResize, signal),
  };
}

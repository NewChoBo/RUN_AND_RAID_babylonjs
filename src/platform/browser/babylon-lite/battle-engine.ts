import { liteGraphics } from '@run-and-raid/engine-driver-babylon-lite/graphics.ts';
import type { BattleEngine } from '../rendering/battle-engine.ts';

const driver = async () => (await import('./stage-driver.ts')).babylonLiteStageDriver;

/** Whether this browser can open Lite, which draws only on WebGPU. */
export async function babylonLiteAvailable() {
  const { liteAvailable } = await import('@run-and-raid/engine-driver-babylon-lite/renderer.ts');
  return liteAvailable();
}

export const babylonLiteBattleEngine = {
  graphics: { ...liteGraphics, onOpen: [] },
  fieldDriver: driver,
  practice: { driver, supports: () => babylonLiteAvailable() },
} satisfies BattleEngine;

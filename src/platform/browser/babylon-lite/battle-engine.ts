import { liteGraphics } from '@run-and-raid/engine-driver-babylon-lite/graphics.ts';
import type { StageRequirements } from '@run-and-raid/engine-core/contract/driver.ts';
import { meetsCapabilities } from '@run-and-raid/engine-core/runtime/stage-requirements.ts';
import type { BattleEngine } from '../rendering/battle-engine.ts';

/** Lite samples pose layers and fetches every file by its address; it needs WebGPU. */
async function babylonLiteAvailable(requirements: StageRequirements) {
  if (!meetsCapabilities({ poseLayers: true }, requirements)) return false;
  const { liteAvailable } = await import('@run-and-raid/engine-driver-babylon-lite/renderer.ts');
  return liteAvailable();
}

export const babylonLiteBattleEngine = {
  label: 'Babylon Lite (WebGPU)',
  graphics: { ...liteGraphics, onOpen: [] },
  driver: async () => (await import('./stage-driver.ts')).babylonLiteStageDriver,
  available: babylonLiteAvailable,
} satisfies BattleEngine;

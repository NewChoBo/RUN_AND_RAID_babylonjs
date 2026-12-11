import { babylonGraphics } from '@run-and-raid/engine-driver-babylon/graphics.ts';
import type { BattleEngine } from '../rendering/battle-engine.ts';

export const babylonBattleEngine = {
  graphics: babylonGraphics,
  fieldDriver: async () => (await import('./stage-driver.ts')).babylonFieldDriver,
  practice: { driver: async () => (await import('./stage-driver.ts')).babylonStageDriver },
} satisfies BattleEngine;

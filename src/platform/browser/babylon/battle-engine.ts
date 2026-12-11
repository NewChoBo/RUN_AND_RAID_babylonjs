import { babylonGraphics } from '@run-and-raid/engine-driver-babylon/graphics.ts';
import type { BattleEngine } from '../rendering/battle-engine.ts';

export const babylonBattleEngine = {
  // The graphics interface is chosen when the canvas is made.
  graphics: { ...babylonGraphics, onOpen: ['api'] },
  fieldDriver: async () => (await import('./stage-driver.ts')).babylonFieldDriver,
  practice: { driver: async () => (await import('./stage-driver.ts')).babylonStageDriver },
} satisfies BattleEngine;

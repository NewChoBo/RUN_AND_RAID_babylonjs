import { babylonGraphics } from '@run-and-raid/engine-driver-babylon/graphics.ts';
import type { BattleEngine } from '../rendering/battle-engine.ts';

export const babylonBattleEngine = {
  label: 'Babylon.js',
  // The graphics interface is chosen when the canvas is made.
  graphics: { ...babylonGraphics, onOpen: ['api'] },
  driver: async () => (await import('./stage-driver.ts')).babylonStageDriver,
} satisfies BattleEngine;

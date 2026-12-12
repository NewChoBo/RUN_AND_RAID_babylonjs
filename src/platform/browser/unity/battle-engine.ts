import type { BattleEngine } from '../rendering/battle-engine.ts';
import { unityGraphics } from './graphics.ts';
import { unityStageAvailable } from './stage-availability.ts';

export const unityBattleEngine = {
  label: 'Unity',
  // The grade and the resolution go to Unity when the field opens.
  graphics: { ...unityGraphics, onOpen: ['grading', 'resolution'] },
  driver: async () => (await import('./stage-driver.ts')).unityStageDriver,
  available: unityStageAvailable,
} satisfies BattleEngine;

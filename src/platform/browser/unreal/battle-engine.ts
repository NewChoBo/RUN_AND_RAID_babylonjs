import type { BattleEngine } from '../rendering/battle-engine.ts';
import { unrealGraphics } from './graphics.ts';
import { unrealStageAvailable } from './stage-availability.ts';

export const unrealBattleEngine = {
  label: 'Unreal',
  // The host applies every look setting as it arrives.
  graphics: { ...unrealGraphics, onOpen: [] },
  driver: async () => (await import('./stage-driver.ts')).unrealStageDriver,
  available: unrealStageAvailable,
} satisfies BattleEngine;

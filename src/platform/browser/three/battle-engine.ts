import type { BattleEngine } from '../rendering/battle-engine.ts';

export const threeBattleEngine = {
  raid: {
    driver: async () => (await import('./stage-driver.ts')).threeStageDriver,
  },
  survival: {
    driver: async () => (await import('./stage-driver.ts')).threeStageDriver,
  },
} satisfies BattleEngine;

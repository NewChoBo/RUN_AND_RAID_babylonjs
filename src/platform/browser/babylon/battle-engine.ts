import type { BattleEngine } from '../rendering/battle-engine.ts';

export const babylonBattleEngine = {
  raid: {
    driver: async () => (await import('./stage-driver.ts')).babylonRaidDriver,
  },
  fieldDriver: async () => (await import('./stage-driver.ts')).babylonFieldDriver,
  practice: { driver: async () => (await import('./stage-driver.ts')).babylonStageDriver },
} satisfies BattleEngine;

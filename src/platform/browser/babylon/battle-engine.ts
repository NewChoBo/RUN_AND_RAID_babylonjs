import type { BattleEngine } from '../rendering/battle-engine.ts';

export const babylonBattleEngine = {
  openRaidCourse: async (...args) =>
    (await import('./raid/raid-course.ts')).openRaidCourse(...args),
  survival: {
    driver: async () => (await import('./stage-driver.ts')).babylonStageDriver,
  },
} satisfies BattleEngine;

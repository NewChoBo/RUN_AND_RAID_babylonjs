import type { BattleEngine } from '../rendering/battle-engine.ts';

export const threeBattleEngine = {
  openRaidCourse: async (...args) =>
    (await import('./raid/raid-course.ts')).openRaidCourse(...args),
  survival: {
    driver: async () => (await import('./stage-driver.ts')).threeStageDriver,
  },
} satisfies BattleEngine;

import type { BattleEngine } from '../rendering/battle-engine.ts';

export const babylonBattleEngine = {
  openRaidCourse: async (...args) =>
    (await import('./raid/raid-course.ts')).openRaidCourse(...args),
  survival: {
    createView: async (...args) =>
      (await import('./survivors/field-view.ts')).createSurvivalView(...args),
  },
} satisfies BattleEngine;

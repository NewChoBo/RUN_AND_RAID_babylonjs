import type { BattleEngine } from '../rendering/battle-engine.ts';

export const unityBattleEngine = {
  survival: {
    async supports(hero, encounter) {
      if (hero !== 'hammer' || encounter !== 'slime') return false;
      const { unityWebAvailable } = await import('./unity-web.ts');
      return unityWebAvailable();
    },
    createView: async (...args) => (await import('./survival-view.ts')).createSurvivalView(...args),
  },
} satisfies BattleEngine;

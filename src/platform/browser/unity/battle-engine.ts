import type { BattleEngine } from '../rendering/battle-engine.ts';
import { unityDesktop } from '../rendering/native-shell.ts';
import { supportsUnitySurvival } from './stage-transport.ts';

export const unityBattleEngine = {
  survival: {
    async supports(hero, encounter) {
      if (!supportsUnitySurvival(hero, encounter)) return false;
      if (unityDesktop) return true;
      const { unityWebAvailable } = await import('./unity-web.ts');
      return unityWebAvailable();
    },
    createView: async (...args) =>
      (await import('./survivors/survival-view.ts')).createSurvivalView(...args),
  },
} satisfies BattleEngine;

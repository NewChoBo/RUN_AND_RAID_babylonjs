import type { BattleEngine } from '../rendering/battle-engine.ts';
import { unityDesktop } from '../rendering/native-shell.ts';
import { supportsUnityPractice } from './stage-transport.ts';

export const unityBattleEngine = {
  // Unity grades the field by strength and lets the player pick neither feature nor interface.
  // The grade and the resolution go to Unity when the field opens.
  graphics: { features: ['grading'], apis: [], onOpen: ['grading', 'resolution'] },
  practice: {
    async supports(hero, encounter) {
      if (!supportsUnityPractice(hero, encounter)) return false;
      if (unityDesktop) return true;
      const { unityWebAvailable } = await import('./unity-web.ts');
      return unityWebAvailable();
    },
    createView: async (...args) => (await import('./practice-view.ts')).createPracticeView(...args),
  },
} satisfies BattleEngine;

import type { BattleEngine } from '../rendering/battle-engine.ts';
import { unityDesktop } from '../rendering/native-shell.ts';
import { unityGraphics } from './graphics.ts';
import { supportsUnityPractice } from './stage-transport.ts';

export const unityBattleEngine = {
  // The grade and the resolution go to Unity when the field opens.
  graphics: { ...unityGraphics, onOpen: ['grading', 'resolution'] },
  practice: {
    driver: async () => (await import('./stage-driver.ts')).unityStageDriver,
    async supports(hero, encounter) {
      if (!supportsUnityPractice(hero, encounter)) return false;
      if (unityDesktop) return true;
      const { unityWebAvailable } = await import('./unity-web.ts');
      return unityWebAvailable();
    },
  },
} satisfies BattleEngine;

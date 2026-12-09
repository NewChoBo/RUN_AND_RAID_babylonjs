import type { BattleEngine } from '../rendering/battle-engine.ts';

const driver = async () => (await import('./stage-driver.ts')).threeStageDriver;

export const threeBattleEngine = {
  fieldDriver: driver,
  practice: { driver },
} satisfies BattleEngine;

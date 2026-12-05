import type { SurvivalStage } from '#game/survivors/run/survival-round.ts';
import { survivalAugments } from './augments.ts';

const lightning = {
  radius: 2.4,
  damage: 14,
  stunSeconds: 0.5,
  telegraphSeconds: 1.2,
  spread: 7,
} as const;

/**
 * The first stage: eight rounds that mix the field's three kinds of fight. Hordes grow, the
 * lightning makes the player move, and each half ends with a boss.
 */
export const survivalStageOne: SurvivalStage = {
  introSeconds: 2.5,
  breakSeconds: 3,
  experienceScale: 0.6,
  augments: survivalAugments,
  choiceCount: 3,
  powerEvery: 3,
  pool: { slime: 16, bee: 10, mushroom: 6, kingSlime: 1, spitter: 1 },
  rounds: [
    {
      kind: 'horde',
      seconds: 40,
      wave: { monsters: ['slime'], minimum: 3, maximum: 6, intervalSeconds: 2.5 },
    },
    {
      kind: 'horde',
      seconds: 45,
      wave: { monsters: ['slime', 'bee'], minimum: 5, maximum: 10, intervalSeconds: 1.8 },
    },
    {
      kind: 'hazard',
      seconds: 35,
      wave: { monsters: ['slime'], minimum: 3, maximum: 6, intervalSeconds: 2.5 },
      lightning: { ...lightning, everySeconds: 1.1, count: 3 },
    },
    {
      kind: 'boss',
      seconds: 0,
      boss: 'kingSlime',
      wave: { monsters: ['slime', 'bee'], minimum: 3, maximum: 6, intervalSeconds: 3 },
    },
    {
      kind: 'horde',
      seconds: 50,
      wave: {
        monsters: ['slime', 'bee', 'mushroom', 'spitter'],
        minimum: 8,
        maximum: 14,
        intervalSeconds: 1.5,
      },
      enemyDamagePercent: 10,
      enemyToughnessPercent: 10,
    },
    {
      kind: 'hazard',
      seconds: 40,
      wave: { monsters: ['bee', 'mushroom'], minimum: 5, maximum: 9, intervalSeconds: 2 },
      lightning: { ...lightning, everySeconds: 1, count: 4, damage: 16 },
      enemyDamagePercent: 15,
      enemyToughnessPercent: 15,
    },
    {
      kind: 'horde',
      seconds: 55,
      wave: {
        monsters: ['slime', 'bee', 'mushroom', 'spitter'],
        minimum: 12,
        maximum: 20,
        intervalSeconds: 1.2,
      },
      enemyDamagePercent: 20,
      enemyToughnessPercent: 20,
    },
    {
      kind: 'boss',
      seconds: 0,
      boss: 'kingSlime',
      wave: { monsters: ['bee', 'mushroom'], minimum: 4, maximum: 8, intervalSeconds: 2.5 },
      lightning: { ...lightning, everySeconds: 2.4, count: 3, damage: 18 },
      enemyDamagePercent: 30,
      enemyToughnessPercent: 25,
    },
  ],
};

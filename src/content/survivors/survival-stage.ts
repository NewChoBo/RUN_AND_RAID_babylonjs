import { fromLegacyHealth } from '#game/combat/health-units.ts';
import type { SurvivalStage } from '#game/survivors/run/survival-round.ts';
import { survivalAugments } from './augments.ts';

const lightning = {
  radius: 2.4,
  damage: fromLegacyHealth(14),
  stunSeconds: 0.5,
  telegraphSeconds: 1.2,
  spread: 7,
} as const;

/**
 * The first stage: ten rounds that mix the field's three kinds of fight. A new kind of monster
 * comes in almost every round, first among slimes and then in mixes; champions lead the later
 * hordes, the lightning makes the player move, and each half ends with a boss.
 */
export const survivalStageOne: SurvivalStage = {
  introSeconds: 2.5,
  breakSeconds: 3,
  experienceScale: 0.6,
  augments: survivalAugments,
  choiceCount: 3,
  powerEvery: 3,
  pool: {
    slime: 14,
    bee: 10,
    mushroom: 6,
    spitter: 2,
    charger: 4,
    exploder: 6,
    splitter: 4,
    splitling: 12,
    brute: 2,
    mortar: 3,
    healer: 2,
    kingSlime: 1,
  },
  rounds: [
    {
      kind: 'horde',
      seconds: 35,
      wave: { monsters: ['slime'], minimum: 3, maximum: 6, intervalSeconds: 2.5 },
    },
    {
      // The charger: one lane to step out of, among slimes and bees.
      kind: 'horde',
      seconds: 40,
      wave: {
        monsters: ['slime', 'bee', 'slime', 'bee', 'charger'],
        minimum: 5,
        maximum: 10,
        intervalSeconds: 1.8,
      },
    },
    {
      // The exploder: rings to leave, on top of the lightning's.
      kind: 'hazard',
      seconds: 35,
      wave: { monsters: ['slime', 'exploder'], minimum: 3, maximum: 7, intervalSeconds: 2.5 },
      lightning: { ...lightning, everySeconds: 1.1, count: 3 },
    },
    {
      // The splitter, every one felled three more to clear, and the mushroom that soaks blows.
      kind: 'horde',
      seconds: 40,
      wave: {
        monsters: ['slime', 'bee', 'splitter', 'mushroom', 'exploder'],
        minimum: 5,
        maximum: 10,
        intervalSeconds: 2,
      },
    },
    {
      kind: 'boss',
      seconds: 0,
      boss: 'kingSlime',
      wave: { monsters: ['slime', 'bee', 'charger'], minimum: 3, maximum: 6, intervalSeconds: 3 },
    },
    {
      // The mortar and the spitter: shots from far off while the horde closes in.
      kind: 'horde',
      seconds: 45,
      wave: {
        monsters: ['slime', 'bee', 'mushroom', 'spitter', 'mortar', 'splitter'],
        minimum: 8,
        maximum: 14,
        intervalSeconds: 1.5,
      },
      enemyDamagePercent: 10,
      enemyToughnessPercent: 10,
    },
    {
      // The first champion, with a healer behind it.
      kind: 'horde',
      seconds: 45,
      elites: ['brute'],
      wave: {
        monsters: ['slime', 'bee', 'charger', 'healer', 'exploder'],
        minimum: 6,
        maximum: 11,
        intervalSeconds: 1.8,
      },
      enemyDamagePercent: 15,
      enemyToughnessPercent: 15,
    },
    {
      kind: 'hazard',
      seconds: 40,
      wave: {
        monsters: ['bee', 'mushroom', 'mortar', 'exploder'],
        minimum: 5,
        maximum: 9,
        intervalSeconds: 2,
      },
      lightning: { ...lightning, everySeconds: 1, count: 4, damage: fromLegacyHealth(16) },
      enemyDamagePercent: 15,
      enemyToughnessPercent: 15,
    },
    {
      // Everything at once, led by two champions.
      kind: 'horde',
      seconds: 55,
      elites: ['brute', 'brute'],
      wave: {
        monsters: [
          'slime',
          'bee',
          'mushroom',
          'spitter',
          'charger',
          'exploder',
          'splitter',
          'mortar',
          'healer',
        ],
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
      wave: {
        monsters: ['bee', 'mushroom', 'charger', 'healer'],
        minimum: 4,
        maximum: 8,
        intervalSeconds: 2.5,
      },
      lightning: { ...lightning, everySeconds: 2.4, count: 3, damage: fromLegacyHealth(18) },
      enemyDamagePercent: 30,
      enemyToughnessPercent: 25,
    },
  ],
};

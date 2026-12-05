import type { Augment } from '#game/survivors/run/augment.ts';

/**
 * The augments a level-up can offer. Stat augments stack up to five times; special ones change
 * how a run plays and come up less often.
 */
export const survivalAugments = [
  {
    id: 'edge',
    tier: 'stat',
    weight: 10,
    maxLevel: 5,
    effect: { kind: 'stats', stats: { damageDealtPercent: 10 } },
  },
  {
    id: 'hide',
    tier: 'stat',
    weight: 10,
    maxLevel: 5,
    effect: { kind: 'stats', stats: { damageTakenPercent: -6 } },
  },
  {
    id: 'haste',
    tier: 'stat',
    weight: 9,
    maxLevel: 5,
    effect: { kind: 'stats', stats: { attackSpeedPercent: 12 } },
  },
  {
    id: 'focus',
    tier: 'stat',
    weight: 8,
    maxLevel: 5,
    effect: { kind: 'modifiers', modifiers: { cooldownReductionPercent: 7 } },
  },
  {
    id: 'stride',
    tier: 'stat',
    weight: 8,
    maxLevel: 5,
    effect: { kind: 'run', field: 'moveSpeedPercent', amount: 7 },
  },
  {
    id: 'leech',
    tier: 'stat',
    weight: 7,
    maxLevel: 5,
    effect: { kind: 'modifiers', modifiers: { basicDrainPercent: 4, skillDrainPercent: 3 } },
  },
  {
    id: 'pierce',
    tier: 'stat',
    weight: 6,
    maxLevel: 5,
    effect: { kind: 'stats', stats: { armorPenetrationPercent: 12, magicPenetrationPercent: 12 } },
  },
  {
    id: 'magnet',
    tier: 'stat',
    weight: 6,
    maxLevel: 3,
    effect: { kind: 'run', field: 'pickupPercent', amount: 50 },
  },
  {
    id: 'scholar',
    tier: 'stat',
    weight: 6,
    maxLevel: 3,
    effect: { kind: 'run', field: 'experiencePercent', amount: 15 },
  },
  {
    id: 'mending',
    tier: 'stat',
    weight: 6,
    maxLevel: 3,
    effect: { kind: 'run', field: 'regenPercentPerSecond', amount: 0.5 },
  },
  {
    id: 'fury',
    tier: 'special',
    weight: 4,
    maxLevel: 3,
    effect: { kind: 'run', field: 'rageOnKill', amount: 4 },
  },
  {
    id: 'chain',
    tier: 'special',
    weight: 4,
    maxLevel: 3,
    effect: { kind: 'chain', targets: 1, share: 0.5, reach: 5 },
  },
  {
    id: 'burst',
    tier: 'special',
    weight: 4,
    maxLevel: 3,
    effect: { kind: 'deathBlast', radius: 2.6, powerScale: 1.2 },
  },
  {
    id: 'aura',
    tier: 'special',
    weight: 4,
    maxLevel: 3,
    effect: { kind: 'aura', radius: 3.2, everySeconds: 1.5, powerScale: 0.6 },
  },
  {
    id: 'ward',
    tier: 'special',
    weight: 3,
    maxLevel: 1,
    effect: { kind: 'lightningWard' },
  },
] as const satisfies readonly Augment[];

export type SurvivalAugmentId = (typeof survivalAugments)[number]['id'];

import { morePulses, moreShots, piercing, wider, type HeroPower } from '../hero-power.ts';

/** Fire arrows: each level burns what an arrow hits for this many seconds more. */
export const fireArrowSeconds = 3;

/** Longshot's powers: arrows that go through, more arrows, a heavier rain, arrows on fire. */
export const longshotPowers: readonly HeroPower[] = [
  {
    // Longshot's own rules read the level: every arrow, basic attacks too, sets its mark alight.
    id: 'longshot:fire-arrows',
    slot: 'all',
    maxLevel: 2,
    change: { kind: 'ignite', value: fireArrowSeconds },
  },
  {
    id: 'longshot:q-pierce',
    slot: 0,
    maxLevel: 1,
    change: { kind: 'pierce' },
    skill: piercing,
  },
  {
    id: 'longshot:q-fan',
    slot: 0,
    maxLevel: 2,
    change: { kind: 'multishot', value: 2 },
    // The volley keeps its arrow spacing and fans wider.
    skill: (rule, level) => moreShots(rule, 2 * level, Math.PI / 25),
  },
  {
    id: 'longshot:w-storm',
    slot: 1,
    maxLevel: 2,
    change: { kind: 'morePulses', value: 2 },
    skill: (rule, level) => morePulses(rule, 2 * level),
  },
  {
    id: 'longshot:w-wide',
    slot: 1,
    maxLevel: 2,
    change: { kind: 'wider', value: 30 },
    skill: (rule, level) => wider(rule, 1 + 0.3 * level),
  },
];

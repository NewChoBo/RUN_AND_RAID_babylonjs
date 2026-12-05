import { harder, moreShots, wider, type HeroPower } from '../hero-power.ts';

/** Flare's powers: three fireballs, a wider burst, a bigger and hotter pillar. */
export const flarePowers: readonly HeroPower[] = [
  {
    id: 'flare:q-triple',
    slot: 0,
    maxLevel: 1,
    change: { kind: 'multishot', value: 2 },
    skill: (rule) => moreShots(rule, 2, 0.26),
  },
  {
    id: 'flare:w-wide',
    slot: 1,
    maxLevel: 2,
    change: { kind: 'wider', value: 40 },
    skill: (rule, level) => wider(rule, 1 + 0.4 * level),
  },
  {
    id: 'flare:r-wide',
    slot: 3,
    maxLevel: 2,
    change: { kind: 'wider', value: 30 },
    skill: (rule, level) => wider(rule, 1 + 0.3 * level),
  },
  {
    id: 'flare:r-harder',
    slot: 3,
    maxLevel: 2,
    change: { kind: 'harder', value: 40 },
    skill: (rule, level) => harder(rule, 1 + 0.4 * level),
  },
];

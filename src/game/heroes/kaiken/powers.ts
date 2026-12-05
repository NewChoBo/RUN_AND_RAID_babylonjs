import { moreShots, spinFor, wider, type HeroPower } from '../hero-power.ts';
import { moonDance } from './tuning.ts';

/** Kaiken's powers: more crescents, more rising moons, a longer and wider moon dance. */
export const kaikenPowers: readonly HeroPower[] = [
  {
    id: 'kaiken:q-crescents',
    slot: 0,
    maxLevel: 2,
    change: { kind: 'multishot', value: 2 },
    skill: (rule, level) => moreShots(rule, 2 * level, 0.3),
  },
  {
    id: 'kaiken:w-waves',
    slot: 1,
    maxLevel: 2,
    change: { kind: 'multishot', value: 2 },
    skill: (rule, level) => moreShots(rule, 2 * level, 0.34),
  },
  {
    id: 'kaiken:r-long',
    slot: 3,
    maxLevel: 2,
    change: { kind: 'longer', value: 50 },
    skill: (rule, level) => spinFor(rule, moonDance.ticks * (1 + 0.5 * level), { locksJump: true }),
  },
  {
    id: 'kaiken:r-wide',
    slot: 3,
    maxLevel: 2,
    change: { kind: 'wider', value: 30 },
    skill: (rule, level) => wider(rule, 1 + 0.3 * level),
  },
];

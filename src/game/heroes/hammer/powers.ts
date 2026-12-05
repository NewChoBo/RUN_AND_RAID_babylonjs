import { attackFramesPerSecond } from '#content/combat/attack-timing.ts';
import { spinFor, wider, type HeroPower } from '../hero-power.ts';
import { hammerTuning } from './tuning.ts';

const spinTicks = hammerTuning.e.durationSeconds * attackFramesPerSecond;

/** Hammer's powers: a wider slam, a longer and wider whirlwind, a heavier throw. */
export const hammerPowers: readonly HeroPower[] = [
  {
    id: 'hammer:q-wide',
    slot: 0,
    maxLevel: 2,
    change: { kind: 'wider', value: 35 },
    skill: (rule, level) => wider(rule, 1 + 0.35 * level),
  },
  {
    id: 'hammer:e-long',
    slot: 2,
    maxLevel: 2,
    change: { kind: 'longer', value: 50 },
    skill: (rule, level) => spinFor(rule, spinTicks * (1 + 0.5 * level), { cancelOnRetap: true }),
  },
  {
    id: 'hammer:e-wide',
    slot: 2,
    maxLevel: 2,
    change: { kind: 'wider', value: 25 },
    skill: (rule, level) => wider(rule, 1 + 0.25 * level),
  },
  {
    id: 'hammer:r-crater',
    slot: 3,
    maxLevel: 2,
    change: { kind: 'wider', value: 60 },
    // The throw's splash grows around the struck target.
    skill: (rule, level) => wider(rule, 1 + 0.6 * level),
  },
];

import { electricBarrier } from '../barrier-styles.ts';
import { ultimateColumnTicks, ultimateSpreadTicks } from '#game/heroes/jade/tuning.ts';
import type { HeroFxProfile } from './types.ts';

export const jadeFx = {
  tint: '#6affc1',
  sprite: 'magic_01',
  particles: 'spiral',
  wardOrb: { color: '#8aeaff', diameter: 0.31, height: 2 },

  basic: {
    projectileColor: '#b9e9ff',
  },
  skills: {
    // Jade's ward is lightning held around an ally.
    q: { barrier: electricBarrier },
    // Original R: a column of light comes down at the centre, then broad bands of pale light
    // spread slowly along the ground in five directions, with lightning down each. They stand for
    // 0.8 s once they reach their ends. A lane's front is where the beam hits.
    r: {
      lightLanes: {
        color: '#9fc8ff',
        coreColor: '#f2f8ff',
        // The lanes hit 0.6 m to either side.
        width: 1.2,
        holdTicks: ultimateColumnTicks,
        extendTicks: ultimateSpreadTicks,
        lifeTicks: ultimateColumnTicks + ultimateSpreadTicks + 24,
        opacity: 0.5,
        column: { color: '#cfe4ff', height: 11, width: 1.1, opacity: 0.85 },
        bolts: {
          color: '#f0f6ff',
          everyTicks: 2,
          kinks: 5,
          stray: 0.4,
          height: 0.9,
          width: 0.035,
          opacity: 1,
        },
      },
      // The lanes are the hit: no ring around Jade, no stray strokes.
      shockwave: false,
      strays: false,
    },
    e: {
      linkEndpoint: {
        color: '#abcfff',
        pattern: 'glint',
        opacity: 0.76,
        ticks: 8,
        width: [0.86, 0.52],
      },
    },
  },
} as const satisfies HeroFxProfile;

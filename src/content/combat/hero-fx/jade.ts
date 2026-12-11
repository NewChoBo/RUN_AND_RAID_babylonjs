import { electricBarrier } from '../barrier-styles.ts';
import { ultimateGatherTicks, ultimateSpreadTicks } from '#game/heroes/jade/tuning.ts';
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
    // Original R: the ways ahead show on the ground, and five upright pillars of electricity
    // stand together on the orb, then part and move slowly away from it in five directions that
    // lean toward the front, standing straight the whole way. They look
    // like the columns the boss calls down, about twice as strong: brighter, taller, with more
    // strands. They stand for 0.8 s once they reach their ends. A pillar stands where it hits.
    r: {
      pillarLanes: {
        glowColor: '#1f7aff',
        strandColor: '#a340ff',
        coreColor: '#effcff',
        // The beams hit 0.6 m to either side.
        width: 1.2,
        height: 10,
        holdTicks: ultimateGatherTicks,
        extendTicks: ultimateSpreadTicks,
        lifeTicks: ultimateGatherTicks + ultimateSpreadTicks + 24,
        opacity: 0.9,
        // A dense bundle redrawn every other tick: it buzzes as it grinds out.
        flickerTicks: 2,
        jag: 0.3,
        strands: 7,
        // The ways the pillars will go show on the ground as the cast lands.
        path: { color: '#5f9dff', opacity: 0.4, fadeInTicks: 3 },
      },
      // The pillars are the hit: no ring around Jade, no stray strokes.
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

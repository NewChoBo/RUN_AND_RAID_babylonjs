import type { HeroFxProfile } from './types.ts';

export const aliceFx = {
  tint: '#ffe0a8',
  sprite: 'magic_01',
  particles: 'spiral',
  attachment: { kind: 'orbitingOrb', name: 'Holy Orb', color: '#ffe0a8' },

  basic: {
    flightLight: { color: '#fff4dc', pattern: 'glint', opacity: 0.88, width: 0.64 },
    projectileColor: '#fff4dc',
  },
  skills: {
    q: {
      groundPulse: {
        color: '#fff0c4',
        impactColor: '#fff4d5',
        pattern: 'burst',
        startWidth: 0.42,
        expandTicks: 5,
        opacity: 0.8,
        reducedMotionOpacity: 0.7,
        particles: {
          color: '#fff4d5',
          pattern: 'glint',
          opacity: 0.76,
          count: 6,
          lifeTicks: 10,
          width: 0.38,
          endWidth: 0.5,
          baseHeight: 0.16,
          lift: 0.5,
          distance: [0.24, 0.83],
          variation: 0.25,
        },
      },
    },
    w: {
      alliedHealPulse: {
        color: '#cbdfff',
        pattern: 'halo',
        startWidth: 0.66,
        expandTicks: 12,
        opacity: 0.92,
        reducedMotionOpacity: 0.66,
        radius: 1.65,
        durationTicks: 27,
        particles: {
          count: 7,
          lifeTicks: 26,
          color: '#f2f7ff',
          pattern: 'glint',
          opacity: 0.92,
          width: 0.3,
          endWidth: 0.85,
          baseHeight: 0.43,
          lift: 1.7,
          distance: [0.3, 0.85],
          variation: 0.35,
        },
      },
    },
    e: {
      barrier: {
        surface: 'ripple',
        surfaceOpacity: 0.3,
        surfaceTurnsPerSecond: 0.05,
        color: '#fff1cb',
        opacity: 0.12,
        rimOpacity: 0.68,
        glintColor: '#fff5d9',
        glintWidth: 0.24,
        glints: [
          { x: -0.53, y: -0.27, z: -0.41 },
          { x: 0.36, y: -0.45, z: -0.44 },
          { x: 0.48, y: 0.31, z: 0.42 },
          { x: -0.31, y: 0.44, z: 0.4 },
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;

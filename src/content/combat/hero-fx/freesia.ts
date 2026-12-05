import type { HeroFxProfile } from './types.ts';

export const freesiaFx = {
  tint: '#98efbc',
  sprite: 'magic_01',
  particles: 'spiral',

  decoy: {
    skill: 2,
    allyOpacity: 0.28,
    flash: { color: '#ffddd5', opacity: 0.95, seconds: 0.26, width: [1.05, 2.65] },
    rim: { color: '#ffc5bd', opacity: 0.5, seconds: 0.36 },
  },
  skills: {
    q: {
      groundPulse: {
        color: '#f28eac',
        impactColor: '#ffdbc9',
        pattern: 'burst',
        castSeconds: 0.94,
        startWidth: 0.54,
        expandTicks: 8,
        opacity: 0.72,
        reducedMotionOpacity: 0.72,
        rings: [
          { radiusScale: 1, height: 0.09, rise: 0, opacity: 0.83 },
          { radiusScale: 0.81, height: 0.13, rise: 0.32, opacity: 0.63 },
          { radiusScale: 0.58, height: 0.2, rise: 0.8, opacity: 0.58 },
        ],
        particles: {
          color: '#ffc8cc',
          pattern: 'glint',
          opacity: 0.88,
          count: 10,
          lifeTicks: 25,
          width: 0.48,
          endWidth: 0.65,
          baseHeight: 0.14,
          lift: 1.35,
          rising: true,
          distance: [0.18, 0.84],
          variation: 0.35,
        },
      },
      periodicContactLight: {
        color: '#d1e882',
        pattern: 'status-spread',
        roughness: 0.25,
        opacity: 0.64,
        ticks: 9,
        width: [0.76, 1.32],
      },
    },
    w: {
      contactLight: {
        contactOnly: true,
        color: '#ffc5e6',
        pattern: 'glint',
        opacity: 0.94,
        ticks: 7,
        width: [0.9, 0.52],
      },
      barrier: {
        surface: 'ripple',
        surfaceOpacity: 0.5,
        surfaceTurnsPerSecond: 0.12,
        color: '#a6e9ff',
        opacity: 0.27,
        rimOpacity: 0.74,
        glintColor: '#d6f6ff',
        glintWidth: 0.16,
        glints: [
          { x: -0.36, y: 0.27, z: -0.5 },
          { x: 0.43, y: -0.26, z: -0.36 },
        ],
      },
    },
    r: {
      trap: {
        color: '#83b9aa',
        opacity: 0.48,
        pattern: 'status-spread',
        roughness: 0.42,
        widthInRadii: 2,
        impact: { color: '#bcebd8', opacity: 0.65, seconds: 0.3 },
      },
    },
  },
} as const satisfies HeroFxProfile;

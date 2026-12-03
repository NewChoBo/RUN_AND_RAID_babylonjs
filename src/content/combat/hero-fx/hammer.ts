import type { HeroFxProfile } from './types.ts';

export const hammerFx = {
  tint: '#ffac51',
  sprite: 'scorch_01',
  particles: 'heavy',
  basic: { weaponImpact: 'blunt' },

  skills: {
    e: { suppressDefaultSpin: true, weaponImpact: 'blunt' },
    w: { weaponImpact: 'blunt' },

    q: {
      weaponImpact: 'blunt',

      groundPulse: {
        color: '#a6d4ed',
        impactColor: '#d7edff',
        pattern: 'status-spread',
        roughness: 0.75,
        startWidth: 0.48,
        expandTicks: 5,
        opacity: 0.49,
        reducedMotionOpacity: 0.5,
        particles: {
          count: 5,
          lifeTicks: 8,
          color: '#cfe9f8',
          pattern: 'glint',
          opacity: 0.65,
          roughness: 0.75,
          width: 0.3,
          endWidth: 0.5,
          baseHeight: 0.09,
          lift: 0.28,
          distance: [0.24, 0.93],
          variation: 0.34,
        },
      },
    },
    r: {
      weaponImpact: 'blunt',

      hammerImpact: {
        shellColor: '#ffdc8b',
        flashColor: '#fff5c3',
        ringColor: '#ffe3a3',
        shellSeconds: 0.32,
        flashSeconds: 0.13,
        groundSeconds: 0.58,
        shellRadiusScale: [0.24, 0.53],
        groundRadiusScale: [0.33, 1],
        shellBands: [
          { scale: 0.94, lift: -0.17, pitch: 0.18, roll: -0.13 },
          { scale: 0.81, lift: -0.34, pitch: -0.24, roll: 0.16 },
          { scale: 0.86, lift: 0.25, pitch: 0.25, roll: 0.12 },
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;

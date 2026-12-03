import type { HeroFxProfile } from './types.ts';

export const flareFx = {
  tint: '#ff7544',
  sprite: 'scorch_01',
  particles: 'vortex',

  skills: {
    w: {
      groundPulse: {
        color: '#ffb45e',
        pattern: 'status-spread',
        startWidth: 0.76,
        expandTicks: 6,
        opacity: 0.56,
        reducedMotionOpacity: 0.5,
        particles: {
          count: 6,
          lifeTicks: 13,
          color: '#ffc876',
          pattern: 'glint',
          opacity: 0.72,
          roughness: 0.5,
          width: 0.4,
          endWidth: 0.45,
          baseHeight: 0.14,
          lift: 0.74,
          distance: [0.22, 0.82],
          variation: 0.28,
        },
      },
    },
    q: {
      projectile: 'fireball',

      orbFlight: {
        name: 'Flare fireball',
        size: { x: 0.65, y: 0.65, z: 0.85 },
        rim: '#ff6622',
        center: '#ffe99e',
        height: 1,
        ripplePerTick: 0.28,
        halo: { color: '#ff751f', pattern: 'halo', width: 1.7, widthRipple: 0.09, opacity: 0.82 },
        wake: {
          color: '#ff902f',
          pattern: 'haze',
          width: 1.04,
          widthRipple: 0.1,
          length: 0.78,
          opacity: 0.58,
          bend: 0.07,
          rise: 0.16,
          fadeInDistance: 0.45,
        },
      },
    },
  },
} as const satisfies HeroFxProfile;

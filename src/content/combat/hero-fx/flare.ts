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
      chargeWind: {
        coreColor: '#ffc562',
        coreHeight: 1.12,
        coreOffset: 0.72,
        coreWidth: [0.25, 0.85],
        coreStartsAt: 0.55,
      },
      releaseLight: {
        color: '#ffb64a',
        pattern: 'glint',
        ticks: 4,
        width: [0.85, 1.8],
        opacity: 0.82,
      },
      orbFlight: {
        name: 'Flare fireball',
        size: { x: 0.65, y: 0.65, z: 0.85 },
        rim: '#ff6622',
        center: '#ffe99e',
        height: 1,
        ripplePerTick: 0.28,
        halo: { color: '#ff751f', pattern: 'halo', width: 1.7, widthRipple: 0.09, opacity: 0.82 },
        wake: {
          color: '#ff751f',
          pattern: 'haze',
          width: 1.36,
          widthRipple: 0.1,
          length: 2.8,
          opacity: 0.72,
          bend: 0.17,
          rise: 0.13,
          fadeInDistance: 0.45,
          segments: 4,
        },
      },
      areaFlames: {
        seconds: 0.4,
        riseSeconds: 0.08,
        rim: { color: '#ff9a36', opacity: 0.4 },
        flames: [
          { offset: [0, 0], width: 1.75, height: 3.4 },
          { offset: [-0.35, -0.22], width: 1.3, height: 2.6 },
          { offset: [0.37, 0.14], width: 1.42, height: 2.9 },
          { offset: [0.11, -0.42], width: 1.1, height: 2.2 },
          { offset: [-0.13, 0.42], width: 1.24, height: 2.5 },
        ],
      },
    },
  },
} as const satisfies HeroFxProfile;

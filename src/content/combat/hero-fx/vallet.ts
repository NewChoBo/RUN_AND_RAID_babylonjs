import type { HeroFxProfile } from './types.ts';

export const valletFx = {
  tint: '#ea9a8c',
  sprite: 'spark_05',
  particles: 'arrows',

  basic: {
    weaponImpact: 'bullet',

    releaseLight: {
      color: '#fff0bf',
      pattern: 'glint',
      roughness: 0.25,
      opacity: 0.82,
      ticks: 2,
      width: [1.05, 0.63],
      rotation: -0.25,
    },
  },
  skills: {
    q: { weaponImpact: 'bullet' },

    w: {
      projectile: 'pellet',
      weaponImpact: 'bullet',

      releaseLight: {
        color: '#ffdb79',
        pattern: 'glint',
        roughness: 0.5,
        opacity: 0.92,
        ticks: 4,
        width: [1.4, 0.8],
        rotation: -0.25,
      },
    },
    r: {
      projectile: 'slug',
      weaponImpact: 'bullet',
      usesDefaultPeriodicImpact: true,

      periodicContactLight: {
        color: '#cf5242',
        pattern: 'status-spread',
        roughness: 0.5,
        opacity: 0.6,
        ticks: 6,
        width: [0.86, 1.45],
      },
    },
  },
} as const satisfies HeroFxProfile;

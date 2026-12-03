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
    q: {
      weaponImpact: 'bullet',
      homingFlight: {
        color: '#262126',
        size: { x: 0.45, y: 0.45, z: 0.49 },
        halo: { color: '#ffb85e', pattern: 'halo', width: 0.64, opacity: 0.38 },
      },
      releaseLight: {
        color: '#fff2cf',
        pattern: 'glint',
        roughness: 0.25,
        opacity: 0.98,
        ticks: 4,
        width: [2.25, 1.05],
      },
      contactLight: {
        contactOnly: true,
        offsetTowardSource: 0.38,
        color: '#fff1c1',
        pattern: 'halo',
        opacity: 1,
        ticks: 4,
        width: [1.6, 2.75],
        afterglow: {
          color: '#ff8127',
          pattern: 'halo',
          roughness: 0.5,
          opacity: 0.98,
          delayTicks: 1,
          ticks: 9,
          width: [2.5, 3.15],
        },
      },
    },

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

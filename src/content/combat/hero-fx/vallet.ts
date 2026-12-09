import { combatParticle } from '../asset-paths.ts';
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
        texture: combatParticle('scorch_01'),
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
    e: {
      groundPulse: {
        color: '#ffcf59',
        impactColor: '#ffe198',
        pattern: 'burst',
        opacity: 0.56,
        castSeconds: 1,
        lightTicks: 9,
        startWidth: 1,
        expandTicks: 0,
        reducedMotionOpacity: 0.6,
        rings: [
          { radiusScale: 1, height: 0.1, rise: 0.15, opacity: 1 },
          { radiusScale: 0.77, height: 0.16, rise: 0.23, opacity: 0.83 },
        ],
        particles: {
          color: '#fff2a6',
          pattern: 'glint',
          opacity: 1,
          count: 12,
          lifeTicks: 8,
          width: 0.53,
          endWidth: 0.44,
          baseHeight: 0.32,
          lift: 0.95,
          distance: [0.77, 0.96],
          variation: 0.24,
        },
        cracks: {
          color: '#211d1c',
          opacity: 0.91,
          radiusScale: 0.91,
          delayTicks: 3,
          fadeTicks: 10,
        },
      },
    },
    r: {
      projectile: 'slug',
      chargeFlash: { color: '#ffcb7c' },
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

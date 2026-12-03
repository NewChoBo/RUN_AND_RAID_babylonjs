import type { HeroFxProfile } from './types.ts';

export const longshotFx = {
  tint: '#ffdf79',
  sprite: 'spark_05',
  particles: 'arrows',

  arrowColors: {
    arrow: '#c9ff91',
    trail: '#76eb42',
    basic: '#c3b396',
    ultimate: '#a1fd54',
    ultimateWake: '#68ff1c',
    beam: '#c1ff88',
    beamGlow: '#41c71a',
  },
  basic: {
    weaponImpact: 'arrow',

    projectileColor: '#e7e0ca',
  },
  skills: {
    e: { weaponImpact: 'arrow' },

    r: {
      projectile: 'arrow',
      weaponImpact: 'arrow',

      releaseLight: {
        color: '#d9f3ff',
        pattern: 'haze',
        roughness: 0.25,
        opacity: 0.94,
        ticks: 5,
        width: [3.1, 4.2],
        rotation: Math.PI / 2,
      },
      chargeWind: {
        coreColor: '#f1ffc1',
        coreHeight: 1.05,
        coreOffset: 0.48,
        coreWidth: [0.32, 1.35],
        wind: {
          color: '#e2f8ff',
          gatherRadius: [2.4, 0.66],
          releaseRadius: [0.9, 4.2],
          releaseSeconds: 0.42,
          turns: 0.8,
          arcs: [
            { radius: 1, height: 0.12, phase: 0 },
            { radius: 0.84, height: 0.28, phase: 2.1 },
            { radius: 1.08, height: 0.08, phase: 4.2 },
          ],
        },
      },
    },
    q: {
      projectile: 'arrow',
      weaponImpact: 'arrow',

      arrowVolley: {
        width: 1.18,
        length: 1.28,
        wake: { length: 0.34, width: 0.29, opacity: 0.55 },
      },
    },
    w: {
      weaponImpact: 'arrow',

      arrowRain: {
        drops: 72,
        layouts: 12,
        maxRadiusFraction: 0.97,
        angle: 0.22,
        firstLandingSeconds: 0.28,
        lastLandingLeadSeconds: 0.035,
        flightSeconds: [0.2, 1 / 3],
        lingerSeconds: [0.065, 0.165],
        altitudeMetres: [4.6, 7],
        groundHeightMetres: 0.06,
      },
    },
  },
} as const satisfies HeroFxProfile;

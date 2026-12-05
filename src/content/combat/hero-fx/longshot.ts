import type { HeroFxProfile } from './types.ts';

const arrowColors = {
  arrow: '#c9ff91',
  trail: '#76eb42',
  basic: '#c3b396',
  ultimate: '#a1fd54',
  ultimateWake: '#68ff1c',
  beam: '#c1ff88',
  beamGlow: '#41c71a',
} as const;

// Fire arrows: every arrow and its wake turn to flame.
const fireArrowColors = {
  arrow: '#ffb347',
  trail: '#ff6a1a',
  basic: '#ffc875',
  ultimate: '#ffd36b',
  ultimateWake: '#ff7a1c',
  beam: '#ffe2a6',
  beamGlow: '#ff6100',
} as const;

export const longshotFx = {
  tint: '#ffdf79',
  sprite: 'spark_05',
  particles: 'arrows',

  arrowColors,
  powers: { 'longshot:fire-arrows': { arrowColors: fireArrowColors } },
  // What a fire arrow leaves on its mark: smaller tongues than Flare's burn, the same light.
  burn: {
    ignition: { color: '#ffe3a0', pattern: 'glint', ticks: 6, width: [0.9, 1.9], opacity: 0.85 },
    ember: { color: '#ff6a1a', pattern: 'halo', diameter: 1.6, height: 0.9, opacity: 0.5 },
    tongues: {
      count: 4,
      cycleSeconds: 0.5,
      turnsPerSecond: 0.6,
      radius: 0.3,
      baseHeight: 0.55,
      lift: 0.6,
      width: [0.34, 0.7],
      height: [0.55, 1.1],
      tilt: 0.36,
      opacity: 0.86,
    },
  },
  basic: {
    weaponImpact: 'arrow',

    projectileColor: '#e7e0ca',
  },
  skills: {
    // Rolling Shot: each arrow leaves a green beam down to the road, splashes upward on landing
    // and stays planted. The faint rim shows the 3 m hit area of that one arrow.
    e: {
      weaponImpact: 'arrow',

      airVolley: {
        beam: { color: '#7cf04a', pattern: 'halo', opacity: 0.8, width: 0.34, lingerTicks: 10 },
        splay: {
          color: '#8dff5c',
          pattern: 'halo',
          opacity: 0.78,
          blades: 5,
          spread: 0.6,
          width: 0.24,
          height: [0.75, 1.45],
          ticks: 8,
        },
        glow: { color: '#5fe03a', pattern: 'halo', opacity: 0.62, width: [1.1, 2], ticks: 8 },
        rim: { color: '#76eb42', opacity: 0.3, seconds: 0.2 },
      },
    },

    r: {
      projectile: 'arrow',
      weaponImpact: 'arrow',
      shotDraw: {
        color: arrowColors.ultimate,
        beam: { color: arrowColors.beam, glow: arrowColors.trail },
      },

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

      // Original 0:37.4-0:39.5: a green ring runs out across the area every 0.5 s while the
      // arrows fall. Each ring starts on a damage pulse and stops at the 6 m hit radius.
      // A ring runs from 0.8 of the radius to its edge over 0.35 s, fading all the way.
      pulseWave: {
        color: '#7dff4f',
        startScale: 0.8,
        expandTicks: 10.5,
        lifeTicks: 10.5,
        holdTicks: 0,
        rings: [{ radiusScale: 1, thickness: 0.04, height: 0.1, opacity: 0.85 }],
      },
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

import { frozeTuning } from '#game/heroes/froze/tuning.ts';
import type { HeroFxProfile } from './types.ts';

// The four Froze models place Bip001 Pelvis at 1.015–1.018 m above the grounded feet.
export const counterFx = {
  hipHeightMetres: 1.02,
  bladeCount: 5,
  bladeRadiusMetres: 1.5,
  bladeScale: [0.34, 0.37, 0.56],
  wakeStartMetres: 1.82,
  wakeLengthMetres: 3.25 - 1.82,
  wakeHalfWidthMetres: 0.22,
  turnRadiansPerSecond: Math.PI,
} as const;

export const crystalFx = {
  radiusMetres: 1.05,
  heightMetres: 1.18,
  bobMetres: 0.17,
  turnRadiansPerSecond: 2.5,
  scale: [0.075, 0.34, 0.075],
} as const;

export const lanceFx = {
  halfLengthMetres: 1.05,
  widthScale: 0.21,
  glintBehindTipMetres: 0.42,
  glintDiameterMetres: 1.24,
  glintPulseMetres: 0.12,
  glintOpacity: 0.85,
  glintColor: '#b7fff7',
} as const;

export const frozeFx = {
  castColors: { ice: '#c6fff8', support: '#adf8ff' },
  tint: '#69d8fb',
  sprite: 'twirl_01',
  particles: 'spiral',
  ice: {
    crystals: { ...crystalFx, capacity: frozeTuning.passive.crystalCapacity },
    counter: { ...counterFx, durationTicks: frozeTuning.e.counter.durationTicks },
    lance: lanceFx,
  },

  skills: {
    r: {
      // The ground itself freezes: the ice stays where it formed while the combatants move on.
      anchor: 'ground',
      // While Froze gathers, cold is drawn in from as far as the ice will reach.
      gathering: {
        color: '#d9f8ff',
        count: 14,
        lifeTicks: 9,
        length: [0.5, 1.5],
        height: [0.15, 1.2],
        width: 0.03,
        opacity: 0.95,
        ring: { color: '#bfefff', opacity: 0.8 },
        wisps: {
          color: '#e6fbff',
          pattern: 'glint',
          count: 6,
          lifeTicks: 10,
          radius: 0.8,
          height: [0.3, 1.9],
          width: [0.35, 0.7],
          opacity: 0.9,
        },
      },
      groundPulse: {
        color: '#a9ebff',
        impactColor: '#d2f3ff',
        pattern: 'frost',
        roughness: 0.5,
        // Original R: the frozen ground stays while its victims are slowed, about 2.5 s. An action
        // is kept for 40 ticks, so the ice stays for that long and thins out over the last third.
        castSeconds: 1.3,
        lightTicks: 40,
        holdTicks: 26,
        // It bursts out of Froze when the windup ends: from nothing to its whole reach in a tenth
        // of a second, with a white flash on her.
        startWidth: 0.12,
        expandTicks: 3,
        easeOut: true,
        opacity: 0.92,
        reducedMotionOpacity: 0.6,
        flash: {
          color: '#ffffff',
          pattern: 'glint',
          opacity: 1,
          ticks: 5,
          width: [2.5, 7],
          height: 1,
        },
        rings: [
          {
            radiusScale: 1,
            thickness: 0.05,
            height: 0.09,
            opacity: 1,
            color: '#ffffff',
            fadeTicks: 9,
          },
        ],
        particles: {
          color: '#d8f8ff',
          pattern: 'glint',
          roughness: 0.25,
          opacity: 0.8,
          count: 10,
          lifeTicks: 18,
          width: 0.48,
          endWidth: 0.64,
          baseHeight: 0.28,
          lift: 0.9,
          distance: [0.38, 0.94],
          variation: 0.35,
        },
      },
    },
  },
} as const satisfies HeroFxProfile;

import type { HeroFxProfile } from './types.ts';

export const frozeFx = {
  tint: '#69d8fb',
  sprite: 'twirl_01',
  particles: 'spiral',

  skills: {
    r: {
      groundPulse: {
        color: '#a9ebff',
        impactColor: '#d2f3ff',
        pattern: 'status-spread',
        roughness: 0.5,
        startWidth: 0.78,
        expandTicks: 5,
        opacity: 0.78,
        reducedMotionOpacity: 0.6,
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

export const frozeCastColors = { ice: '#c6fff8', support: '#adf8ff' } as const;

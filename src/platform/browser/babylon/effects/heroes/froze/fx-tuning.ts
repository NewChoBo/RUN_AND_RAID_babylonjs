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

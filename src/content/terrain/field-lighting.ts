/** Locally baked from a daylight dome and a warm directional highlight. */
export const DAYLIGHT_PROBE = { url: './assets/terrain/daylight.env', intensity: 0.35 } as const;

export const FIELD_LIGHTING = {
  contrast: 1,
  saturation: 0,
  fill: {
    direction: [-0.3, 1, -0.2],
    color: [1, 1, 1],
    ground: [0.15, 0.19, 0.13],
    intensity: 0.7,
  },
  sun: { direction: [0.55, -0.9, 0.32], color: [1, 0.95, 0.82], intensity: 0.65 },
  enhanced: {
    exposure: 1.07,
    contrast: 1.04,
    saturation: 8,
    fillIntensity: 0.62,
    sunIntensity: 0.83,
    rim: { direction: [-0.6, -0.34, -0.72], color: [0.76, 0.88, 1], intensity: 0.22 },
    vignette: { stretch: 0.25, weight: 0.46, color: [0.13, 0.18, 0.15, 0] },
    bloom: { threshold: 1.04, weight: 0.08, kernel: 32, scale: 0.5 },
  },
  shadow: { mapSize: 2048, frustumPadding: 2, depthBias: 0.0003, normalBias: 0.018, darkness: 0.2 },
} as const;

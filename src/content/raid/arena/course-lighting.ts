export const RAID_COURSE_LIGHTING = {
  contrast: 1.13,
  saturation: 16,
  fog: { color: [0.57, 0.66, 0.73], startMetres: 42, endMetres: 136 },
  fill: { color: [0.8, 0.85, 0.93], ground: [0.31, 0.24, 0.17], intensity: 0.73 },
  high: {
    exposure: 1.12,
    contrast: 1.12,
    saturation: 22,
    fillIntensity: 0.66,
    sunIntensity: 1.46,
    rim: { direction: [-0.6, -0.34, -0.72], color: [0.56, 0.76, 1], intensity: 0.44 },
    vignette: { stretch: 0.25, weight: 0.85, color: [0.16, 0.19, 0.26, 0] },
    bloom: { threshold: 0.96, weight: 0.18, kernel: 40, scale: 0.5 },
  },
  sun: {
    color: [1, 0.9, 0.74],
    intensity: 1.04,
    shadow: {
      mapSize: 3072,
      roadsideMargin: 5,
      sceneryHeight: 17,
      frustumPadding: 2,
      depthBias: 0.0003,
      normalBias: 0.018,
      darkness: 0.16,
    },
  },
} as const;

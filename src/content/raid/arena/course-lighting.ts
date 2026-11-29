export const RAID_COURSE_LIGHTING = {
  contrast: 1.13,
  saturation: 16,
  fog: { color: [0.57, 0.66, 0.73], startMetres: 42, endMetres: 136 },
  fill: { color: [0.8, 0.85, 0.93], ground: [0.31, 0.24, 0.17], intensity: 0.73 },
  sun: {
    color: [1, 0.9, 0.74],
    intensity: 1.04,
    shadow: {
      mapSize: 3072,
      roadsideMargin: 5,
      sceneryHeight: 9,
      frustumPadding: 2,
      depthBias: 0.0003,
      normalBias: 0.018,
      darkness: 0.16,
    },
  },
} as const;

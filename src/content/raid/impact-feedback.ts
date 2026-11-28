/** Remake tuning. Damage is measured after armor and absorption; times use simulation ticks. */
export const RAID_IMPACT_FEEDBACK = {
  heavyDamage: 24,
  displacementTicks: 5,
  camera: { durationTicks: 4, maxLiftMetres: 0.052 },
  glint: { durationTicks: 3.5, lightWidth: 1.35, heavyWidth: 2.25 },
  sounds: {
    repeated: { volume: 0.17, pitch: 1.32, gapTicks: 18 },
    light: { volume: 0.36, pitch: 1.15, gapTicks: 4 },
    heavy: { volume: 0.58, pitch: 0.83, gapTicks: 5 },
  },
} as const;

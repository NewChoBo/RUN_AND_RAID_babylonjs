/** Remake tuning. Damage is measured after armor and absorption; times use simulation ticks. */
export const RAID_IMPACT_FEEDBACK = {
  heavyDamage: 24,
  displacementTicks: 5,
  camera: { durationTicks: 4, maxLiftMetres: 0.052 },
  glint: { durationTicks: 3.5, lightWidth: 1.35, heavyWidth: 2.25 },
} as const;

import { combatImpactFeedback } from '../../combat/impact-feedback.ts';

/** Remake tuning. Damage is measured after armor and absorption; times use simulation ticks. */
export const RAID_IMPACT_FEEDBACK = {
  ...combatImpactFeedback,
  displacementTicks: 5,
  camera: { durationTicks: 4, maxLiftMetres: 0.052 },
} as const;

/** Damage is measured after defense and absorption. Durations use simulation ticks. */
export const combatImpactFeedback = {
  heavyDamage: 24,
  glint: { durationTicks: 3.5, lightWidth: 1.35, heavyWidth: 2.25, heavyPhysicalRoughness: 0.75 },
} as const;

import { fromLegacyHealth } from '#game/combat/health-units.ts';
/** Damage is measured after defense and absorption. Durations use simulation ticks. */
export const combatImpactFeedback = {
  heavyDamage: fromLegacyHealth(24),
  /** How long a body takes to catch up to the point a hit moved it to. */
  displacementTicks: 5,
} as const;

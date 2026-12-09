import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
export const stats = {
  ...chartStats.alice,
  power: 0,
  effectPower: fromLegacyHealth(10),
  radius: 6,
} as const;
export const orbDurationSeconds = 5;

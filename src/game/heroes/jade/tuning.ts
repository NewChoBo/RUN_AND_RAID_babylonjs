import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
export const stats = {
  ...chartStats.jade,
  power: 0,
  effectPower: fromLegacyHealth(10),
  radius: 3.4,
} as const;
export const lightningAffinity = { magicResistance: 12.5, magicPenetrationPercent: 10 } as const;
export const dischargeRadius = 3;
export const ultimateReach = 8;

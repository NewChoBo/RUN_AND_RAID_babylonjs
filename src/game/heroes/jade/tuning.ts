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
// The orb's carrier runs this much faster for a second, by W rank (guide 5745).
export const dischargeHastePercent = [20, 25, 30, 35] as const;
// Half the guide's "범위 7m" and "범위 1.2m", which are diameters (guide 5745).
export const chainHopRadius = 3.5;
export const novaRadius = 0.6;
export const ultimateReach = 8;

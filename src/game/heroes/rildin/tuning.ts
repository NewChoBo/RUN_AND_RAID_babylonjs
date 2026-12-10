import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
export const stats = {
  ...chartStats.rildin,

  power: 0,
  effectPower: fromLegacyHealth(9),
  radius: 3.5,
} as const;
export const swordplayWindupScale = 0.25;
// The guide's "범위 5m" for the slash and the counter is a diameter (guide 5746).
export const counterRadius = 2.5;
export const chainSlash = {
  reach: 2.5,
  objectiveDamageScale: 0.5,
  maxHeight: 0.7,
  limit: 4,
  windowTicks: 120,
  recastTicks: 8,
  backstepMetres: 0.75,
  backstepTicks: 4,
} as const;
export const advance = { reach: 3, travelTicks: 6, windowTicks: 60 } as const;
export const unboundSword = { reachBonus: 1.5, durationTicks: 300 } as const;

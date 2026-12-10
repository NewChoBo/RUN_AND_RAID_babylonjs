import { officialAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { standardContact } from '#content/combat/contact-profile.ts';

export const stats = {
  ...chartStats.kaiken,
  power: 0,
  effectPower: fromLegacyHealth(9),
  radius: 3.1,
} as const;
export const fullMoon = {
  // The dash is a run at a fixed speed for a fixed time. Footage shows about 0.6 s and 7 to 8 m
  // against the wagon (docs/restoration/COMBAT-AUDIT.md); the speed is that distance over the time.
  dashMetresPerSecond: 12.5,
  dashSeconds: 0.6,
  spinTicks: 16,
  radius: 2.5,
  hit: officialAmount([80, 110, 140, 170], 0, 0.65),
} as const;
export const fullMoonDashMetres = fullMoon.dashMetresPerSecond * fullMoon.dashSeconds;
export const moonDance = { ticks: 75, radius: 4, hit: officialAmount(90, 0, 0.5) } as const;
export const moonPassive = {
  maxStacks: 5,
  ticksPerStack: 60,
  damagePerStack: 10,
} as const;
export const crescent = {
  reach: 13,
  speed: 19,
  angles: [0],
  pierces: true,
  contact: { ...standardContact, halfWidth: 3, maxHeight: 0.48 },
} as const;
export const crescentHit = officialAmount([105, 130, 155, 180], 0, 0.6);
export const risingMoonHit = officialAmount([95, 105, 115, 125], 0, 0.35);
export const risingMoon = {
  reach: 12,
  speed: 16,
  angles: [-0.34, 0, 0.34],
  hitPerArrow: true,
  repeatHitScale: 0.4,
  pierces: true,
  contact: { ...standardContact, halfWidth: 1 },
} as const;

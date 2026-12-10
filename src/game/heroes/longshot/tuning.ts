import { officialAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { standardContact } from '#content/combat/contact-profile.ts';
import { combatJumpApexMetres } from '../../combat/combatant-height.ts';

export const stats = {
  ...chartStats.longshot,

  power: 0,
  effectPower: fromLegacyHealth(8),
  radius: 2.8,
} as const;
export const scatter = {
  reach: 15,
  speed: 15,
  angles: Array.from({ length: 7 }, (_, i) => ((i - 3) * Math.PI) / 25),
  guide: 'sector',
  hitPerArrow: true,
  repeatHitScale: 0.2,
  pierces: false,
  contact: standardContact,
} as const;
export const ultimate = {
  reach: 20,
  speed: 105,
  // The arrow runs through every enemy on its line, halving with each one passed (guide 5735).
  pierceScale: 0.5,
  contact: standardContact,
} as const;

export const scatterHit = officialAmount([100, 120, 140, 160], 0.7);
export const ultimateHit = { ...officialAmount(400, 0.5), piercesShield: true } as const;
export const arrowRain = {
  range: 13,
  radius: 3,
  pulses: 4,
  // The first hit lands with the first arrows, then one every half second (guide 5735).
  firstPulseTicks: 8,
  intervalTicks: 15,
  hit: officialAmount([75, 90, 105, 120], 0.6),
  objectiveDamageScale: 0.5,
  slowTicks: 30,
  slowPercent: [18, 20, 22, 24],
} as const;
export const rollingShot = {
  travelTicks: 45,
  apexMetres: 2 * combatJumpApexMetres,
  radius: 1.5,
  volleyFrames: [7, 13, 19, 25, 31],
  arrowFlightTicks: 3,
  plantedArrowTicks: 10,
  hit: { ...officialAmount([55, 65, 75, 85], 0, 1.5), recurring: true },
} as const;

import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import { standardContact } from '#content/combat/contact-profile.ts';
import { combatJumpApexMetres } from '../../combat/combatant-height.ts';

export const stats = { ...chartStats.longshot, power: fromLegacyHealth(8), radius: 2.8 } as const;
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
  contact: standardContact,
} as const;

export const scatterHit = { powerScale: 2.5 } as const;
export const ultimateHit = { powerScale: 7, piercesShield: true } as const;
export const arrowRain = {
  range: 13,
  radius: 3,
  pulses: 4,
  // The first hit lands with the first arrows, then one every half second (guide 5735).
  firstPulseTicks: 8,
  intervalTicks: 15,
  powerScale: 2,
  objectiveDamageScale: 0.5,
  slowTicks: 30,
  slowPercent: 18,
} as const;
export const rollingShot = {
  travelTicks: 45,
  apexMetres: 2 * combatJumpApexMetres,
  radius: 1.5,
  volleyFrames: [7, 13, 19, 25, 31],
  arrowFlightTicks: 3,
  plantedArrowTicks: 10,
  hit: { powerScale: 1.625, recurring: true },
} as const;

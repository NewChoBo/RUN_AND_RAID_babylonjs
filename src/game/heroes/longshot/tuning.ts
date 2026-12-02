import { chartStats } from '#content/raid/balance/base-stats.ts';
import { standardContact } from '#content/raid/balance/projectile-contact.ts';
import { RAID_DOUBLE_JUMP_APEX_METRES } from '../../raid/movement/air-movement.ts';

export const stats = { ...chartStats.longshot, power: 8, radius: 2.8 } as const;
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
export const piercing = {
  pierceScale: 0.5,
  reach: 20,
  speed: 105,
  angles: [0],
  pierces: true,
  contact: standardContact,
} as const;

export const scatterHit = { powerScale: 2.5 } as const;
export const piercingHit = { powerScale: 7, piercesShield: true } as const;
export const arrowRain = {
  range: 13,
  radius: 6,
  pulses: 3,
  intervalTicks: 15,
  powerScale: 2,
  slowTicks: 30,
  slowPercent: 18,
} as const;
export const rollingShot = {
  range: 5,
  travelTicks: 45,
  apexMetres: RAID_DOUBLE_JUMP_APEX_METRES,
  radius: 3,
  volleyFrames: [7, 13, 19, 25, 31],
  arrowFlightTicks: 3,
  plantedArrowTicks: 10,
  hit: { powerScale: 1.625, recurring: true },
} as const;

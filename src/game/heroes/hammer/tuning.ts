import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { HeroStats } from '../hero-definition.ts';

export const hammerTuning = {
  stats: { ...chartStats.hammer, power: fromLegacyHealth(12), radius: 6 } satisfies HeroStats,
  passive: { radiusMetres: 3, armorPerEnemy: 6 },
  q: { radiusMetres: 3, powerScale: 3, objectiveDamageScale: 0.75, slowTicks: 30, slowPercent: 10 },
  w: { rangeMetres: 13, radiusMetres: 2.5, powerScale: 2, knockUpTicks: 30 },
  e: { durationSeconds: 2, radiusMetres: 2.9, powerScale: 1 },
  r: {
    rangeMetres: 10,
    powerScale: 7,
    stunTicks: 45,
    splashRadiusMetres: 3,
    splashPowerScale: 3.5,
  },
} as const;

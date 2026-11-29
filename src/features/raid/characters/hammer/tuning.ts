import { chartStats } from '../../../../content/raid/balance/base-stats.ts';
import type { HeroStats } from '../../../../game/raid/heroes/hero-definition.ts';

export const hammerTuning = {
  stats: { ...chartStats.hammer, power: 12, radius: 6 } satisfies HeroStats,
  passive: { radiusMetres: 6, armorPerEnemy: 6 },
  q: { powerScale: 3, slowTicks: 30, slowPercent: 10 },
  w: { rangeMetres: 13, radiusMetres: 5, powerScale: 2, knockUpTicks: 30 },
  e: { durationTicks: 60, powerScale: 1 },
  r: {
    rangeMetres: 10,
    powerScale: 7,
    stunTicks: 45,
    splashRadiusMetres: 6,
    splashPowerScale: 3.5,
  },
} as const;

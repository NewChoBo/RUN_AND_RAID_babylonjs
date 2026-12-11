import { officialAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { HeroStats } from '../hero-definition.ts';

export const hammerTuning = {
  stats: {
    ...chartStats.hammer,

    power: 0,
    effectPower: fromLegacyHealth(12),
    radius: 6,
  } satisfies HeroStats,
  passive: { radiusMetres: 3, armorPerEnemy: 6 },
  q: {
    radiusMetres: 3,
    hit: officialAmount([90, 110, 130, 150], 1.3),
    objectiveDamageScale: 0.75,
    slowTicks: 30,
    slowPercent: [10, 15, 20, 25],
  },
  w: {
    rangeMetres: 13,
    radiusMetres: 2.5,
    hit: officialAmount([145, 165, 185, 205], 0, 0.5),
    // A short hop, not a jump: footage shows the target barely leaving the ground (4:29 of
    // https://www.youtube.com/watch?v=-Fh_uNWDOps&t=268s). Under the jump's gravity it is up
    // about 0.3 s; the guide's "1 second" does not fit a hop this low.
    knockUpApexMetres: 0.5,
  },
  e: { durationSeconds: 2, radiusMetres: 3, hit: officialAmount([28, 33, 38, 43], 0.5) },
  r: {
    rangeMetres: 10,
    hit: officialAmount(310, 0, 0.9),
    stunTicks: 45,
    splashRadiusMetres: 3,
    splashScale: 0.5,
  },
} as const;

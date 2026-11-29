import { chartStats } from '../../../../content/raid/balance/base-stats.ts';
import type { HeroStats } from '../../../../game/raid/heroes/hero-definition.ts';
import { RAID_HZ } from '../../../../game/raid/raid-rules.ts';

type SkillRanks = readonly [number, number, number, number];

export const frozeTuning = {
  stats: { ...chartStats.froze, power: 10, radius: 6 } satisfies HeroStats,
  passive: {
    crystalCapacity: 5,
    crystalCost: [1, 2, 1, 0],
    rechargeTicks: 3 * RAID_HZ,
    basicRechargeBonusTicks: RAID_HZ,
    frostbiteTicks: 4 * RAID_HZ,
    frostbiteDamageMultiplier: 1.25,
  },
  q: {
    rangeMetres: 12,
    // The guide confirms a thrown lance. Its travel speed is a reconstruction.
    metresPerSecond: 24,
    releaseTicks: 4,
    cooldownTicks: 15,
    powerScale: 3,
    slowTicks: RAID_HZ,
    slowPercent: 6,
  },
  w: {
    rangeMetres: 13,
    cooldownTicks: 25,
    behindTargetMetres: 0.85,
    // The May 25 patch confirms a short delay. The exact duration is unknown.
    basicRecoveryTicks: 6,
    powerScale: 4,
    slowTicks: RAID_HZ,
    slowPercent: 15,
  },
  e: {
    guardTicks: 2 * RAID_HZ,
    // GM skill guide 5742 and balance patch 9789. Flat damage uses the source scale.
    cooldownSeconds: [10, 9, 8, 7] as const satisfies SkillRanks,
    counter: {
      durationTicks: 3 * RAID_HZ,
      intervalTicks: RAID_HZ / 2,
      radiusMetres: 6,
      powerScale: 0.2,
      baseDamage: [19, 26, 33, 40] as const satisfies SkillRanks,
      frostbiteBonus: [4, 5, 6, 7] as const satisfies SkillRanks,
      flatDamageDivisor: 3,
    },
  },
  r: { radiusMetres: 12, powerScale: 3, stunTicks: 15, slowTicks: 60, slowPercent: 40 },
} as const;

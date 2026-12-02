import { chartStats } from '#content/raid/balance/base-stats.ts';
import type { HeroStats } from '../hero-definition.ts';
import { RAID_HZ } from '../../raid/raid-rules.ts';

export const hofTuning = {
  stats: { ...chartStats.hof, power: 10, radius: 4.2 } satisfies HeroStats,
  jet: {
    capacity: 60,
    ceilingMetres: 5,
    // Preserve the original 0.12 m per step in 30 Hz replays.
    liftMetresPerSecond: 0.12 * 30,
    rechargePerSecond: 15,
    fuelPerSecond: 30,
  },
  placement: {
    rangeMetres: 6,
    setupTicks: 36,
    lifetimeTicks: 15 * RAID_HZ,
    baseHp: 140,
    hpPerRank: 55,
    contactRadius: 0.44,
  },
  targetHeight: { runnerOffsetMetres: 1, wagonMetres: 1.9 },
  eventRetention: { shotTicks: RAID_HZ, blastTicks: 12 },
  objectiveSkillDamageScale: 0.5,
  // Q deploys a gun, W deploys a frost turret, and E deploys a thunder turret.
  turrets: [
    { rangeMetres: 20, intervalTicks: 15, powerScale: 0.9 },
    {
      rangeMetres: 16,
      intervalTicks: 30,
      powerScale: 1.3,
      slowTicks: RAID_HZ,
      slowPercent: 15,
      // GLB ice muzzles stand at about 0.65 m. The original flight speed is unconfirmed.
      muzzleHeightMetres: 0.65,
      projectileMetresPerSecond: 36,
    },
    {
      rangeMetres: 14,
      intervalTicks: RAID_HZ,
      powerScale: 0.8,
      overload: { contactIntervalTicks: 3 * RAID_HZ, powerScale: 0.7, silenceTicks: RAID_HZ },
    },
  ],
  r: {
    radiusMetres: 6,
    powerScale: 6,
    overlapBonusScale: 0.35,
    remainingCooldownScale: 0.5,
  },
} as const;

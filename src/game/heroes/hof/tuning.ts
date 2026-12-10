import { officialAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { HeroStats } from '../hero-definition.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';

export const hofTuning = {
  stats: {
    ...chartStats.hof,
    power: 0,
    effectPower: fromLegacyHealth(10),
    radius: 4.2,
  } satisfies HeroStats,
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
    lifetimeTicks: 15 * authoredCombatHz,
    baseHp: 140,
    hpPerRank: 55,
    gunDefenseGearShare: 0.5,
    contactRadius: 0.44,
  },
  targetHeight: { combatantOffsetMetres: 1, objectiveMetres: 1.9 },
  eventRetention: { shotTicks: authoredCombatHz, blastTicks: 12 },
  objectiveSkillDamageScale: 0.5,
  // Q deploys a gun, W deploys a frost turret, and E deploys a thunder turret. A turret reaches
  // half the guide's "범위 20/16/14m", which is the diameter of its attack area (guide 5738).
  turrets: [
    { rangeMetres: 10, intervalTicks: 15, hit: officialAmount([55, 65, 75, 85], 1) },
    {
      rangeMetres: 8,
      intervalTicks: 30,
      hit: officialAmount([65, 80, 95, 110], 0, 0.6),
      slowTicks: authoredCombatHz,
      slowPercent: [15, 20, 25, 30],
      // GLB ice muzzles stand at about 0.65 m. The original flight speed is unconfirmed.
      muzzleHeightMetres: 0.65,
      projectileMetresPerSecond: 36,
    },
    {
      rangeMetres: 7,
      intervalTicks: authoredCombatHz,
      hit: officialAmount([40, 50, 60, 70], 0, 0.6),
      overload: {
        contactIntervalTicks: 3 * authoredCombatHz,
        hit: officialAmount([34, 41, 49, 56], 0, 0.5),
        silenceTicks: authoredCombatHz,
      },
    },
  ],
  r: {
    radiusMetres: 3,
    hit: officialAmount(380, 0, 0.75),
    overlapBonusScale: 0.35,
    remainingCooldownScale: 0.5,
  },
} as const;

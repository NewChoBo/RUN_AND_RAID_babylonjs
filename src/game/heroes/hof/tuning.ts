import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { HeroStats } from '../hero-definition.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';

export const hofTuning = {
  stats: { ...chartStats.hof, power: fromLegacyHealth(10), radius: 4.2 } satisfies HeroStats,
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
    contactRadius: 0.44,
  },
  targetHeight: { combatantOffsetMetres: 1, wagonMetres: 1.9 },
  eventRetention: { shotTicks: authoredCombatHz, blastTicks: 12 },
  objectiveSkillDamageScale: 0.5,
  // Q deploys a gun, W deploys a frost turret, and E deploys a thunder turret.
  turrets: [
    { rangeMetres: 20, intervalTicks: 15, powerScale: 0.9 },
    {
      rangeMetres: 16,
      intervalTicks: 30,
      powerScale: 1.3,
      slowTicks: authoredCombatHz,
      slowPercent: 15,
      // GLB ice muzzles stand at about 0.65 m. The original flight speed is unconfirmed.
      muzzleHeightMetres: 0.65,
      projectileMetresPerSecond: 36,
    },
    {
      rangeMetres: 14,
      intervalTicks: authoredCombatHz,
      powerScale: 0.8,
      overload: {
        contactIntervalTicks: 3 * authoredCombatHz,
        powerScale: 0.7,
        silenceTicks: authoredCombatHz,
      },
    },
  ],
  r: {
    radiusMetres: 3,
    powerScale: 6,
    overlapBonusScale: 0.35,
    remainingCooldownScale: 0.5,
  },
} as const;

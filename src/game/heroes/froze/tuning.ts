import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { HeroStats } from '../hero-definition.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';

type SkillRanks = readonly [number, number, number, number];

export const frozeTuning = {
  stats: { ...chartStats.froze, power: fromLegacyHealth(10), radius: 6 } satisfies HeroStats,
  passive: {
    crystalCapacity: 5,
    crystalCost: [1, 2, 1, 0],
    rechargeTicks: 3 * authoredCombatHz,
    basicRechargeBonusTicks: authoredCombatHz,
    frostbiteTicks: 4 * authoredCombatHz,
    frostbiteDamageMultiplier: 1.25,
  },
  q: {
    rangeMetres: 12,
    // The guide confirms a thrown lance. Its travel speed is a reconstruction.
    metresPerSecond: 24,
    releaseTicks: 4,
    // No cooldown in the guide: crystals pace it, and a throw cannot repeat before its release.
    cooldownTicks: 0,
    powerScale: 3,
    slowTicks: authoredCombatHz,
    slowPercent: 6,
  },
  w: {
    rangeMetres: 13,
    // No cooldown in the guide. A blink moves at once, so its recovery holds the next skill for a
    // moment; Ice Lance, Blink, Blink still spends all five crystals in well under a second.
    recoveryTicks: 6,
    behindTargetMetres: 0.85,
    // The May 25 patch confirms a short delay. The exact duration is unknown.
    basicRecoveryTicks: 6,
    powerScale: 4,
    slowTicks: authoredCombatHz,
    slowPercent: 15,
  },
  e: {
    guardTicks: 2 * authoredCombatHz,
    // GM skill guide 5742 and balance patch 9789. Flat damage uses the source scale.
    cooldownSeconds: [10, 9, 8, 7] as const satisfies SkillRanks,
    counter: {
      durationTicks: 3 * authoredCombatHz,
      intervalTicks: authoredCombatHz / 2,
      radiusMetres: 3,
      powerScale: 0.2,
      baseDamage: [19, 26, 33, 40] as const satisfies SkillRanks,
      frostbiteBonus: [4, 5, 6, 7] as const satisfies SkillRanks,
      flatDamageDivisor: 3,
    },
  },
  r: {
    radiusMetres: 6,
    powerScale: 3,
    stunTicks: 15,
    slowTicks: 60,
    slowPercent: 40,
    // The cast animation gathers for 21 of its frames (at 30 a second) and then throws its arms
    // out: the ground freezes on that frame, not on the cast.
    windupFrames: 21,
  },
} as const;

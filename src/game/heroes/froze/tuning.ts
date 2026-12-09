import { officialAmount } from '../../combat/skill-amount.ts';
import { fromLegacyHealth } from '../../combat/health-units.ts';
import { chartStats } from '#content/combat/hero-stats.ts';
import type { HeroStats } from '../hero-definition.ts';
import { authoredCombatHz } from '../../session/tick-time.ts';

type SkillRanks = readonly [number, number, number, number];

export const frozeTuning = {
  stats: {
    ...chartStats.froze,
    power: 0,
    effectPower: fromLegacyHealth(10),
    radius: 6,
  } satisfies HeroStats,
  passive: {
    crystalCapacity: 5,
    crystalCost: [1, 2, 1, 0],
    rechargeTicks: 3 * authoredCombatHz,
    basicRechargeBonusTicks: authoredCombatHz,
    frostbiteTicks: 4 * authoredCombatHz,
  },
  q: {
    rangeMetres: 12,
    // The guide confirms a thrown lance. Its travel speed is a reconstruction.
    metresPerSecond: 24,
    releaseTicks: 4,
    // No cooldown in the guide: crystals pace it, and a throw cannot repeat before its release.
    cooldownTicks: 0,
    hit: officialAmount([80, 90, 100, 110], 0, 0.2),
    slowTicks: authoredCombatHz,
    slowPercent: [6, 8, 10, 12],
  },
  w: {
    rangeMetres: 13,
    // No cooldown in the guide. A blink moves at once, so its recovery holds the next skill for a
    // moment; Ice Lance, Blink, Blink still spends all five crystals in well under a second.
    recoveryTicks: 6,
    behindTargetMetres: 0.85,
    // The May 25 patch confirms a short delay. The exact duration is unknown.
    basicRecoveryTicks: 6,
    hit: officialAmount([155, 180, 205, 230], 0, 0.6),
    slowTicks: authoredCombatHz,
    slowPercent: 15,
  },
  e: {
    guardTicks: 2 * authoredCombatHz,
    // GM skill guide 5742 and balance patch 9789.
    cooldownSeconds: [10, 9, 8, 7] as const satisfies SkillRanks,
    counter: {
      durationTicks: 3 * authoredCombatHz,
      intervalTicks: authoredCombatHz / 2,
      radiusMetres: 3,
      hit: officialAmount([19, 26, 33, 40], 0, 0.2),
      frostbiteBonus: [4, 5, 6, 7] as const satisfies SkillRanks,
    },
  },
  r: {
    radiusMetres: 6,
    hit: officialAmount(370, 0, 0.7),
    stunTicks: 15,
    slowTicks: 60,
    slowPercent: 40,
    // The cast animation gathers for 21 of its frames (at 30 a second) and then throws its arms
    // out: the ground freezes on that frame, not on the cast.
    windupFrames: 21,
  },
} as const;

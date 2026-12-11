import { fromLegacyHealth } from '#game/combat/health-units.ts';
import { heroKit, type HeroId, type ORIGINAL_HERO_IDS } from '#game/heroes/hero-id.ts';
import type { HeroStats } from '#game/heroes/hero-definition.ts';
import type { CombatModifiers } from '#game/combat/combat-loadout.ts';

// The cafe chart (3424) publishes bars, not absolute values. These scales are in game units.
const health = { 2: 950, 3: 1000, 4: 1220, 5: 1400 };
const basicDamage = { 3: fromLegacyHealth(12), 4: fromLegacyHealth(15), 5: fromLegacyHealth(18) };
// Start-to-start at 30 Hz. The longest default basic take is 30 ticks.
const attackIntervalTicks = { 3: 36, 4: 34, 5: 32 };

// The distances are calibrated in chase metres; the source publishes only four relative grades.
const basicReach = { 1: 3.5, 2: 4.5, 4: 9, 5: 11 };

export interface HeroChartGrades {
  readonly hp: keyof typeof health;
  readonly attack: keyof typeof basicDamage;
  readonly speed: keyof typeof attackIntervalTicks;
  readonly range: keyof typeof basicReach;
}

type ChartHero = Exclude<(typeof ORIGINAL_HERO_IDS)[number], 'freesia'>;

const chartGrades = {
  hammer: { hp: 4, attack: 4, speed: 4, range: 1 },
  longshot: { hp: 3, attack: 3, speed: 4, range: 5 },
  flare: { hp: 2, attack: 3, speed: 3, range: 5 },
  hof: { hp: 3, attack: 3, speed: 3, range: 5 },
  alice: { hp: 2, attack: 3, speed: 3, range: 5 },
  kali: { hp: 3, attack: 3, speed: 5, range: 1 },
  kaiken: { hp: 3, attack: 4, speed: 5, range: 2 },
  abyss: { hp: 2, attack: 3, speed: 3, range: 5 },
  froze: { hp: 3, attack: 3, speed: 5, range: 2 },
  magnus: { hp: 5, attack: 5, speed: 3, range: 1 },
  swift: { hp: 4, attack: 4, speed: 4, range: 1 },
  rildin: { hp: 4, attack: 4, speed: 4, range: 1 },
  jade: { hp: 2, attack: 3, speed: 3, range: 5 },
  theresa: { hp: 4, attack: 4, speed: 4, range: 1 },
  drizz: { hp: 4, attack: 4, speed: 4, range: 1 },
  vallet: { hp: 3, attack: 3, speed: 4, range: 4 },
} as const satisfies Record<ChartHero, HeroChartGrades>;

const basicAttackOverrides: Partial<Record<ChartHero, number>> = {
  hammer: basicDamage[4] + 2,
  longshot: basicDamage[3],
  flare: 48,
  drizz: basicDamage[4] - 2,
};
// Base health changes in dated balance notices: Hof +40 (4/25, 9789); Flare +20, Theresa +30,
// Magnus +30, Rildin −50 (5/2, 11486); Rildin +20 (5/15, 22016); Kali +30 (6/2, 29581).
const hpOffsets: Partial<Record<ChartHero, number>> = {
  hof: 40,
  flare: 20,
  theresa: 30,
  magnus: 30,
  rildin: -30,
  kali: 30,
};

// Health read off the original's bar where a clear measurement leaves its grade by more than the
// error of one pixel: one division is 200 (docs/ORIGINAL.md#주자). Hammer showed 6.35–6.45
// divisions on the developers' 960×720 stream, less a skin's 20. Alice showed 4.9 unequipped at
// 720p, and a 122 hit took 12.3% of her bar.
const measuredHp: Partial<Record<ChartHero, number>> = {
  hammer: 1260,
  alice: 980,
};

function rated(hero: ChartHero, { hp, attack, speed, range }: HeroChartGrades) {
  return {
    reach: basicReach[range],
    hp: measuredHp[hero] ?? health[hp] + (hpOffsets[hero] ?? 0),
    basicAttack: basicAttackOverrides[hero] ?? basicDamage[attack],
    cooldown: attackIntervalTicks[speed],
  };
}

export const chartStats = Object.fromEntries(
  (Object.entries(chartGrades) as [ChartHero, HeroChartGrades][]).map(([hero, grades]) => [
    hero,
    rated(hero, grades),
  ]),
) as Record<ChartHero, ReturnType<typeof rated>>;

export function heroChartGrades(hero: HeroId): HeroChartGrades | undefined {
  const kit = heroKit(hero);
  return Object.hasOwn(chartGrades, kit) ? chartGrades[kit as ChartHero] : undefined;
}

export function adjustedBasicStats(
  base: Pick<HeroStats, 'hp' | 'basicAttack' | 'cooldown' | 'reach'>,
  modifiers: CombatModifiers,
) {
  return {
    hp: base.hp + (modifiers.hp ?? 0),
    basicAttack: base.basicAttack + (modifiers.basicAttack ?? 0),
    cooldown: Math.round(base.cooldown / (1 + (modifiers.basicSpeedPercent ?? 0) / 100)),
    reach: base.reach,
  };
}

export const freesiaStats = {
  hp: 990,
  basicAttack: fromLegacyHealth(12),
  power: 0,
  effectPower: fromLegacyHealth(10),
  reach: 8,
  cooldown: 32,
  radius: 4,
} as const;
export const magnusStats = {
  ...chartStats.magnus,
  reach: chartStats.magnus.reach + 0.3,
  power: 0,
  effectPower: fromLegacyHealth(10),
  radius: 4,
} as const;

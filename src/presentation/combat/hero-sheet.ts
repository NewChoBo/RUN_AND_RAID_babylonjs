import type { CombatLoadout, CombatModifiers } from '#game/combat/combat-loadout.ts';
import { heroCatalog, heroDefinition, loadHeroes } from '#game/heroes/hero-catalog.ts';
import { heroKit, ORIGINAL_HERO_IDS, type HeroId, type HeroKit } from '#game/heroes/hero-id.ts';
import type { ItemStat } from '#game/items/item-stats.ts';
import { authoredCombatHz } from '#game/session/tick-time.ts';
import {
  heroDefenseGrades,
  heroDefensePercent,
  type DefenseGrade,
} from '#content/combat/hero-defenses.ts';
import { rageDamageToFull } from '#content/combat/hero-rage.ts';
import { swiftRageBonusPercent } from '#content/combat/hero-loadout-fields.ts';
import { adjustedBasicStats, heroChartGrades } from '#content/combat/hero-stats.ts';
import {
  heroRegeneration,
  heroRegenerationGrade,
  type RegenerationGrade,
} from '#content/combat/regeneration.ts';
import {
  loadAndMeasureHeroSkills,
  measureHeroSkills,
  type HeroSkillMeasurement,
} from './skill-measurement.ts';

export interface StatValue {
  readonly base: number;
  readonly current: number;
  readonly changed: boolean;
  readonly grade?: number;
  readonly published?: boolean;
}

export interface DefenseStatValue extends StatValue {
  readonly grade: DefenseGrade;
  readonly published: boolean;
  readonly bonusPoints: number;
}

export interface HeroRegenerationSheet {
  readonly grade: RegenerationGrade;
  readonly published: boolean;
  readonly percentPerSecond: StatValue;
  readonly hpPerSecond: StatValue;
  readonly restingPercentPerSecond: StatValue;
  readonly restingHpPerSecond: StatValue;
  readonly restAfterSeconds: number;
  readonly restMultiplier: number;
  readonly aura?: { readonly share: number; readonly radius: number };
}

export interface HeroRageSheet {
  readonly baseDamageToFull: number | null;
  readonly effectiveDamageToFull: number | null;
  readonly bonusPercent: number;
  readonly changed: boolean;
}

export interface HeroMobilitySheet {
  readonly moveSpeedBonusPercent: number;
  readonly doubleJump: boolean;
  readonly jet?: { readonly ceilingMetres: number; readonly liftMetresPerSecond: number };
}

export interface HeroStatSheet {
  readonly hero: HeroId;
  readonly kit: HeroKit;
  readonly hp: StatValue;
  readonly basicAttack: StatValue;
  readonly power: StatValue;
  readonly attackIntervalSeconds: StatValue;
  readonly attacksPerSecond: StatValue;
  readonly basicDps: StatValue;
  readonly basicRange: StatValue;
  readonly armor: DefenseStatValue;
  readonly magicResist: DefenseStatValue;
  readonly regeneration: HeroRegenerationSheet;
  readonly rage: HeroRageSheet;
  readonly mobility: HeroMobilitySheet;
  readonly loadoutBonuses: readonly (readonly [ItemStat, number])[];
  readonly skills?: HeroSkillMeasurement;
}

export interface HeroSheetOptions {
  readonly modifiers?: CombatModifiers;
  readonly loadout?: CombatLoadout;
  readonly targetGrade?: DefenseGrade;
  readonly includeSkills?: boolean;
}

const modifierOrder: readonly ItemStat[] = [
  'hp',
  'basicAttack',
  'power',
  'armor',
  'magicResistance',
  'armorPenetrationPercent',
  'magicPenetrationPercent',
  'armorPenetration',
  'magicPenetration',
  'basicSpeedPercent',
  'cooldownReductionPercent',
  'moveSpeedPercent',
  'basicDrainPercent',
  'skillDrainPercent',
  'regenPercent',
  'ragePercent',
];

function statDelta(base: number, current: number, grade?: number, published?: boolean): StatValue {
  return {
    base,
    current,
    changed: Math.abs(current - base) > 1e-9,
    ...(grade !== undefined && { grade }),
    ...(published !== undefined && { published }),
  };
}

/**
 * Build a hero's stat sheet directly from live game definitions and optional loadout modifiers.
 * Requires the hero definition to be loaded (and `rend` when `includeSkills` is true).
 */
export function buildHeroStatSheet(
  hero: HeroId,
  { modifiers = {}, loadout = {}, targetGrade = 3, includeSkills = false }: HeroSheetOptions = {},
): HeroStatSheet {
  const def = heroDefinition(hero);
  const kit = heroKit(hero);
  const base = def.stats;
  const adjusted = adjustedBasicStats(base, modifiers);
  const currentPower = base.power + (modifiers.power ?? 0);

  const chart = heroChartGrades(hero);
  const baseInterval = base.cooldown / authoredCombatHz;
  const currentInterval = adjusted.cooldown / authoredCombatHz;
  const baseAps = authoredCombatHz / base.cooldown;
  const currentAps = authoredCombatHz / adjusted.cooldown;
  const baseDps = base.basicAttack * baseAps;
  const currentDps = adjusted.basicAttack * currentAps;

  const defenseGrades = heroDefenseGrades(hero);
  const baseArmor = heroDefensePercent(hero, 'physical');
  const currentArmor = heroDefensePercent(hero, 'physical', modifiers);
  const baseMr = heroDefensePercent(hero, 'magic');
  const currentMr = heroDefensePercent(hero, 'magic', modifiers);

  const regen = heroRegeneration(hero);
  const regenGrade = heroRegenerationGrade(hero);
  const regenScale = 1 + (modifiers.regenPercent ?? 0) / 100;
  const baseRegenPct = regen.percentPerSecond;
  const currentRegenPct = baseRegenPct * regenScale;
  const baseRegenHp = (base.hp * baseRegenPct) / 100;
  const currentRegenHp = (adjusted.hp * currentRegenPct) / 100;

  const baseRage = rageDamageToFull(hero);
  const rageBonus =
    (modifiers.ragePercent ?? 0) || (loadout.swiftRageBonus ? swiftRageBonusPercent : 0);
  const effectiveRage =
    baseRage === null ? null : rageBonus > 0 ? baseRage / (1 + rageBonus / 100) : baseRage;

  const loadoutBonuses: (readonly [ItemStat, number])[] = [];
  for (const key of modifierOrder) {
    const value = modifiers[key];
    if (value) loadoutBonuses.push([key, value]);
  }

  const jet = def.jump?.jet;

  return {
    hero,
    kit,
    hp: statDelta(base.hp, adjusted.hp, chart?.hp, chart !== undefined),
    basicAttack: statDelta(
      base.basicAttack,
      adjusted.basicAttack,
      chart?.attack,
      chart !== undefined,
    ),
    power: statDelta(base.power, currentPower),
    attackIntervalSeconds: statDelta(
      baseInterval,
      currentInterval,
      chart?.speed,
      chart !== undefined,
    ),
    attacksPerSecond: statDelta(baseAps, currentAps, chart?.speed, chart !== undefined),
    basicDps: statDelta(baseDps, currentDps),
    basicRange: statDelta(base.reach, adjusted.reach, chart?.range, chart !== undefined),
    armor: {
      ...statDelta(baseArmor, currentArmor, defenseGrades.physical, defenseGrades.published),
      grade: defenseGrades.physical,
      published: defenseGrades.published,
      bonusPoints: modifiers.armor ?? 0,
    },
    magicResist: {
      ...statDelta(baseMr, currentMr, defenseGrades.magic, defenseGrades.published),
      grade: defenseGrades.magic,
      published: defenseGrades.published,
      bonusPoints: modifiers.magicResistance ?? 0,
    },
    regeneration: {
      grade: regenGrade.grade,
      published: regenGrade.published,
      percentPerSecond: statDelta(
        baseRegenPct,
        currentRegenPct,
        regenGrade.grade,
        regenGrade.published,
      ),
      hpPerSecond: statDelta(baseRegenHp, currentRegenHp),
      restingPercentPerSecond: statDelta(
        baseRegenPct * regen.restMultiplier,
        currentRegenPct * regen.restMultiplier,
      ),
      restingHpPerSecond: statDelta(
        baseRegenHp * regen.restMultiplier,
        currentRegenHp * regen.restMultiplier,
      ),
      restAfterSeconds: regen.restAfterSeconds,
      restMultiplier: regen.restMultiplier,
      ...(regen.aura && { aura: regen.aura }),
    },
    rage: {
      baseDamageToFull: baseRage,
      effectiveDamageToFull: effectiveRage,
      bonusPercent: rageBonus,
      changed:
        baseRage !== null && effectiveRage !== null && Math.abs(effectiveRage - baseRage) > 1e-9,
    },
    mobility: {
      moveSpeedBonusPercent: modifiers.moveSpeedPercent ?? 0,
      doubleJump: (def.jump?.maxJumps ?? 1) > 1,
      ...(jet && {
        jet: {
          ceilingMetres: jet.ceilingMetres,
          liftMetresPerSecond: jet.liftMetresPerSecond,
        },
      }),
    },
    loadoutBonuses,
    ...(includeSkills && {
      skills: measureHeroSkills(hero, { modifiers, loadout, targetGrade }),
    }),
  };
}

/** Ensure required hero definitions are loaded and build a complete hero stat sheet. */
export async function loadHeroStatSheet(
  hero: HeroId,
  options: HeroSheetOptions = {},
): Promise<HeroStatSheet> {
  const needed: HeroId[] = options.includeSkills ? [hero, 'rend'] : [hero];
  if (needed.some((id) => !heroCatalog[id])) await loadHeroes(needed);
  if (options.includeSkills) {
    const skills = await loadAndMeasureHeroSkills(hero, {
      modifiers: options.modifiers,
      loadout: options.loadout,
      targetGrade: options.targetGrade,
    });
    return { ...buildHeroStatSheet(hero, { ...options, includeSkills: false }), skills };
  }
  return buildHeroStatSheet(hero, options);
}

export interface HeroComparisonRow {
  readonly hero: (typeof ORIGINAL_HERO_IDS)[number];
  readonly hp: number;
  readonly hpGrade?: number;
  readonly basicAttack: number;
  readonly attackGrade?: number;
  readonly attacksPerSecond: number;
  readonly speedGrade?: number;
  readonly basicDps: number;
  readonly basicRange: number;
  readonly rangeGrade?: number;
  readonly armorPercent: number;
  readonly armorGrade: DefenseGrade;
  readonly magicResistPercent: number;
  readonly magicResistGrade: DefenseGrade;
  readonly regenPercentPerSecond: number;
  readonly regenGrade: RegenerationGrade;
  readonly rageToFull: number | null;
}

export type HeroComparisonSortKey =
  | 'hero'
  | 'hp'
  | 'basicDps'
  | 'basicAttack'
  | 'attacksPerSecond'
  | 'basicRange'
  | 'armorPercent'
  | 'magicResistPercent'
  | 'regenPercentPerSecond'
  | 'rageToFull';

export type SortDirection = 'asc' | 'desc';

/** Build comparison rows for all 17 original heroes from live definitions. */
export function buildHeroComparisonRows(): HeroComparisonRow[] {
  return ORIGINAL_HERO_IDS.map((hero) => {
    const sheet = buildHeroStatSheet(hero);
    return {
      hero,
      hp: sheet.hp.base,
      hpGrade: sheet.hp.grade,
      basicAttack: sheet.basicAttack.base,
      attackGrade: sheet.basicAttack.grade,
      attacksPerSecond: sheet.attacksPerSecond.base,
      speedGrade: sheet.attacksPerSecond.grade,
      basicDps: sheet.basicDps.base,
      basicRange: sheet.basicRange.base,
      rangeGrade: sheet.basicRange.grade,
      armorPercent: sheet.armor.base,
      armorGrade: sheet.armor.grade,
      magicResistPercent: sheet.magicResist.base,
      magicResistGrade: sheet.magicResist.grade,
      regenPercentPerSecond: sheet.regeneration.percentPerSecond.base,
      regenGrade: sheet.regeneration.grade,
      rageToFull: sheet.rage.baseDamageToFull,
    };
  });
}

/** Ensure all 17 original hero definitions are loaded and build comparison rows. */
export async function loadHeroComparisonRows(): Promise<HeroComparisonRow[]> {
  await loadHeroes(ORIGINAL_HERO_IDS);
  return buildHeroComparisonRows();
}

/** Collapse repeated hit values into a readable sequence, e.g. `[20, 4, 4, 4]` → `20 + 4×3 = 32`. */
export function formatHitSequence(
  hits: readonly number[],
  formatNumber: (value: number) => string = (value) => String(value),
): string {
  if (!hits.length) return '0';
  if (hits.length === 1) return formatNumber(hits[0]!);
  const runs: { value: number; count: number }[] = [];
  for (const value of hits) {
    const prev = runs.at(-1);
    if (prev && prev.value === value) prev.count++;
    else runs.push({ value, count: 1 });
  }
  const total = hits.reduce((sum, n) => sum + n, 0);
  const parts = runs.map((run) =>
    run.count > 1 ? `${formatNumber(run.value)}×${run.count}` : formatNumber(run.value),
  );
  return `${parts.join(' + ')} = ${formatNumber(total)}`;
}

/** Pure deterministic sort for hero comparison rows. Null values always sort last. */
export function sortHeroComparison(
  rows: readonly HeroComparisonRow[],
  key: HeroComparisonSortKey,
  direction: SortDirection,
  labelOf: (hero: HeroComparisonRow['hero']) => string = (hero) => hero,
): HeroComparisonRow[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === 'hero') {
      const cmp = labelOf(a.hero).localeCompare(labelOf(b.hero));
      return cmp * factor;
    }
    const av = a[key];
    const bv = b[key];
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    if (av !== bv) return (av - bv) * factor;
    return labelOf(a.hero).localeCompare(labelOf(b.hero));
  });
}

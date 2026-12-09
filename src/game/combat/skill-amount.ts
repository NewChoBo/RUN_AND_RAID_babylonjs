import { grownPower, type CombatLoadout, type CombatModifiers } from './combat-loadout.ts';
import { storedSkillRank } from '#content/combat/hero-loadout-fields.ts';
import type { Skill } from './combat-state.ts';

type RankedValues = readonly [number, number, number, number];

interface SkillFormula {
  readonly base: number | RankedValues;
  readonly physicalBonus?: number;
  readonly magicBonus?: number;
}

export interface SkillAmount {
  readonly powerScale: number;
  readonly formula?: SkillFormula;
}

/** The original tables add equipment PD and MD to a fixed or rank-dependent base. */
export function officialAmount(base: SkillFormula['base'], physicalBonus = 0, magicBonus = 0) {
  return { powerScale: 1, formula: { base, physicalBonus, magicBonus } };
}

export function skillRank(loadout: CombatLoadout, skill: Exclude<Skill, 3>) {
  // Replays and custom matches can carry the older fields that held one skill's rank.
  return loadout.ranks?.[skill] ?? storedSkillRank(loadout, skill) ?? 1;
}

export function skillAmount(
  combatant: {
    readonly stats: { readonly power: number; readonly effectPower?: number };
    readonly modifiers: CombatModifiers;
    readonly rageLoadout: CombatLoadout;
  },
  skill: Skill,
  { powerScale, formula }: SkillAmount,
) {
  if (!formula) return grownPower(combatant, skill) * powerScale;
  const { base, physicalBonus = 0, magicBonus = 0 } = formula;
  const rank = skill === 3 ? 1 : skillRank(combatant.rageLoadout, skill);
  const ranked = typeof base === 'number' ? base : base[rank - 1]!;
  const growth = skill === 3 ? (combatant.rageLoadout.skillPowerPercent?.[skill] ?? 0) : 0;
  const amount =
    ranked +
    physicalBonus * (combatant.modifiers.basicAttack ?? 0) +
    magicBonus * combatant.stats.power;
  return amount * powerScale * (1 + growth / 100);
}

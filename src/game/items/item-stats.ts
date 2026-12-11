import type { CombatModifiers } from '../combat/combat-loadout.ts';

/** A number an item can raise. The same keys as the combatant's fixed modifiers. */
export type ItemStat = keyof CombatModifiers;
/** One stat an item gives, and how much. */
export type StatBonus = readonly [stat: ItemStat, value: number];

/**
 * The fixed modifiers a set of bonuses gives a combatant: the same stat from several items adds
 * up. Values stay unrounded; the damage steps round (docs/architecture/COMBAT.md#아이템).
 */
export function itemModifiers(bonuses: Iterable<StatBonus>): CombatModifiers {
  const totals: Partial<Record<ItemStat, number>> = {};
  for (const [stat, value] of bonuses) totals[stat] = (totals[stat] ?? 0) + value;
  return totals;
}

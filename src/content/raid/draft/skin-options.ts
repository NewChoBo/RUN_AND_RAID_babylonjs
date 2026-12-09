import type { CombatModifiers } from '#game/combat/combat-loadout.ts';
import type { StatBonus } from '#game/items/item-stats.ts';
import { itemModifiers } from '#game/items/item-stats.ts';
import { gearPageBonuses, type GearPage } from '#content/items/gear-pages.ts';
import { swiftRageBonusPercent } from '#content/combat/hero-loadout-fields.ts';

// Original skin amounts after the June 17 patch. Attack/drain use 1.88 × 2.
export const skinEffects = {
  hp: ['hp', 40],
  resist: ['magicResistance', 7.5],
  armor: ['armor', 7.5],
  attack: ['basicAttack', 3.76],
  pierce: ['armorPenetrationPercent', 9.6],
  speed: ['basicSpeedPercent', 3],
  magicPierce: ['magicPenetrationPercent', 12],
  power: ['power', 6],
  cooldown: ['cooldownReductionPercent', 3],
  move: ['moveSpeedPercent', 0.9],
  drain: ['basicDrainPercent', 3.76],
  rage: ['ragePercent', swiftRageBonusPercent],
} as const satisfies Record<string, StatBonus>;

export function skinBonus(key: string | null) {
  if (key && Object.hasOwn(skinEffects, key)) return skinEffects[key as keyof typeof skinEffects];
}

/** The fixed modifiers of a runner's gear page and skin option. */
export function equipmentModifiers(gear: GearPage = 'empty', skin?: StatBonus): CombatModifiers {
  return itemModifiers([...gearPageBonuses(gear), ...(skin ? [skin] : [])]);
}

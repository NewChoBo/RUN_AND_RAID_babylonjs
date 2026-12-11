import type { ItemStat, StatBonus } from '#game/items/item-stats.ts';

/** The locale key that names each item stat, in the `ui` table. */
const itemStatLabels = {
  hp: 'statHp',
  basicAttack: 'statAttack',
  power: 'statPower',
  armor: 'statArmor',
  magicResistance: 'statResist',
  armorPenetrationPercent: 'statPierce',
  magicPenetrationPercent: 'statMagicPierce',
  armorPenetration: 'statFlatPierce',
  magicPenetration: 'statFlatMagicPierce',
  basicSpeedPercent: 'statSpeed',
  cooldownReductionPercent: 'statCooldown',
  moveSpeedPercent: 'statMove',
  basicDrainPercent: 'statDrain',
  skillDrainPercent: 'statSkillDrain',
  ragePercent: 'statRage',
  regenPercent: 'statRegen',
  criticalChancePercent: 'statCritical',
} as const satisfies Record<ItemStat, string>;

/** A bonus as its label key and its signed value, such as `['statArmor', '+18.2']`. */
export function bonusText([stat, value]: StatBonus) {
  const sign = stat === 'cooldownReductionPercent' ? '−' : '+';
  return [itemStatLabels[stat], sign + value + (stat.endsWith('Percent') ? '%' : '')] as const;
}

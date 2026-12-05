import type { CombatModifiers } from '#game/combat/combat-loadout.ts';
import { swiftRageBonusPercent } from '../balance/rage.ts';

const stats = {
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
} as const satisfies Record<keyof CombatModifiers, string>;
type Stat = keyof typeof stats;
type Bonus = readonly [Stat, number];
export type RaidEquipmentModifiers = CombatModifiers;

export function bonusText([stat, value]: Bonus) {
  const sign = stat === 'cooldownReductionPercent' ? '−' : '+';
  return [stats[stat], sign + value + (stat.endsWith('Percent') ? '%' : '')] as const;
}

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
} as const satisfies Record<string, Bonus>;

export function skinBonus(key: string | null) {
  if (key && Object.hasOwn(skinEffects, key)) return skinEffects[key as keyof typeof skinEffects];
}

export const equipmentPages = {
  empty: [],
  darkKnight: [
    { item: 'sword', stats: [['basicAttack', 8.65]] },
    { item: 'necklace', stats: [['magicPenetrationPercent', 27]] },
    { item: 'helmet', stats: [['regenPercent', 17]] },
    { item: 'armor', stats: [['hp', 93.5]] },
  ],
  kaikenSet: [
    { item: 'shield', stats: [['armor', 18.2]] },
    { item: 'staff', stats: [['power', 16.8]] },
    { item: 'cloak', stats: [['magicResistance', 19.5]] },
    {
      item: 'earring',
      stats: [
        ['basicDrainPercent', 11.7],
        ['skillDrainPercent', 9.36],
      ],
    },
  ],
} as const satisfies Record<string, readonly { item: string; stats: readonly Bonus[] }[]>;

export type GearPage = keyof typeof equipmentPages;
export type GearItem = (typeof equipmentPages)[GearPage][number]['item'];
export const isGearPage = (value: unknown): value is GearPage =>
  typeof value === 'string' && Object.hasOwn(equipmentPages, value);

export function equipmentModifiers(gear: GearPage = 'empty', skin?: Bonus): RaidEquipmentModifiers {
  const pieces: readonly { stats: readonly Bonus[] }[] = equipmentPages[gear];
  const bonuses: Partial<Record<Stat, number>> = {};
  for (const [stat, value] of [
    ...pieces.flatMap((piece) => piece.stats),
    ...(skin ? [skin] : []),
  ]) {
    bonuses[stat] = (bonuses[stat] ?? 0) + value;
  }
  return bonuses;
}

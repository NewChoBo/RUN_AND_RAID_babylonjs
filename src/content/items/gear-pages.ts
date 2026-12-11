import type { StatBonus } from '#game/items/item-stats.ts';
import gearIconSources from './gear-icons.json' with { type: 'json' };

/**
 * Named sets of four pieces of gear with fixed values, as the wagon chase's pick screen offers
 * them. The pick screen already shows item values in the original units (a sword adds about 10
 * attack, a staff 17.6 power), so they are not converted from remake units. They become sets of item instances once items have their own definitions
 * (docs/architecture/COMBAT.md#아이템).
 */
export const equipmentPages = {
  empty: [],
  darkKnight: [
    { item: 'sword', stats: [['basicAttack', 8.65]] },
    { item: 'necklace', stats: [['magicPenetrationPercent', 27]] },
    { item: 'helmet', stats: [['regenPercent', 17]] },
    { item: 'armor', stats: [['hp', 93.5]] },
  ],
  // Shown on the developers' stream of 17–18 May: a rare sword, a sword, a bow and an amulet.
  // Only the set's total was shown. The split follows the sets that share pieces: the rare sword
  // alone gave 9.6 attack, and each common piece gives one stat.
  valletDrain: [
    {
      item: 'sword',
      stats: [
        ['basicAttack', 9.6],
        ['basicSpeedPercent', 8.3],
      ],
    },
    { item: 'sword', stats: [['basicAttack', 10.6]] },
    { item: 'bow', stats: [['criticalChancePercent', 8.6]] },
    {
      item: 'necklace',
      stats: [
        ['basicDrainPercent', 12.2],
        ['skillDrainPercent', 9.36],
      ],
    },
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
} as const satisfies Record<string, readonly { item: string; stats: readonly StatBonus[] }[]>;

export type GearPage = keyof typeof equipmentPages;
export type GearItem = (typeof equipmentPages)[GearPage][number]['item'];
export const isGearPage = (value: unknown): value is GearPage =>
  typeof value === 'string' && Object.hasOwn(equipmentPages, value);

/** Every bonus the pieces of a page give. */
export function gearPageBonuses(page: GearPage = 'empty'): StatBonus[] {
  const pieces: readonly { stats: readonly StatBonus[] }[] = equipmentPages[page];
  return pieces.flatMap((piece) => piece.stats);
}

/** The icon of a piece of gear, if the original's art for it has been found. */
export const gearIcon = (item: GearItem) =>
  Object.hasOwn(gearIconSources, item)
    ? './assets/raid/draft/gear-icons/' + item + '.png'
    : undefined;

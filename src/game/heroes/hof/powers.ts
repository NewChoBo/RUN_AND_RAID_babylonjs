import type { HeroPower } from '../hero-power.ts';

/**
 * Hof's powers: turrets that stand longer, fire faster or take more. His own rules read their
 * levels where he places and fires his turrets.
 */
export const hofPowers: readonly HeroPower[] = [
  { id: 'hof:turret-life', slot: 0, maxLevel: 2, change: { kind: 'longer', value: 50 } },
  { id: 'hof:gun-rate', slot: 0, maxLevel: 2, change: { kind: 'faster', value: 35 } },
  { id: 'hof:frost-rate', slot: 1, maxLevel: 2, change: { kind: 'faster', value: 35 } },
  { id: 'hof:turret-armor', slot: 2, maxLevel: 2, change: { kind: 'sturdier', value: 60 } },
];

export const hofPowerScale = {
  lifePerLevel: 0.5,
  ratePerLevel: 0.35,
  armorPerLevel: 0.6,
} as const;

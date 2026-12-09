import { heroLoadoutFields } from '#content/combat/hero-loadout-fields.ts';
import type { RageLoadout } from '#game/combat/combat-loadout.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

/** Keeps the loadout field this hero owns, when it holds a value a match accepts. */
export function normalizeRaidRageLoadout(hero: HeroId, loadout?: RageLoadout): RageLoadout {
  const { rank, rageBonus } = heroLoadoutFields[hero] ?? {};
  const stored = rank && loadout?.[rank.field];
  if (rank && stored !== undefined && Number.isInteger(stored) && stored >= 2 && stored <= 4)
    return { [rank.field]: stored };
  if (rageBonus && loadout?.[rageBonus.field] === true) return { [rageBonus.field]: true };
  return {};
}

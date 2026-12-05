import type { CombatLoadout } from '../combat/combat-loadout.ts';
import type { CombatantView } from '../combat/combat-state.ts';
import type { Infusion } from '../combat/element.ts';
import { heroCatalog } from './hero-catalog.ts';
import { powerLevel } from './hero-power.ts';

const none: readonly Infusion[] = [];
const cache = new WeakMap<CombatLoadout, readonly Infusion[]>();

/**
 * Every element laid over the attacks of `runner`: its loadout's (items, augments), then those
 * of the powers it holds. Kept for the loadout object: a new loadout makes a new list.
 */
export function attackInfusions(
  runner: Pick<CombatantView, 'hero' | 'rageLoadout'>,
): readonly Infusion[] {
  const loadout = runner.rageLoadout;
  const held = cache.get(loadout);
  if (held) return held;
  const powers = heroCatalog[runner.hero]?.powers ?? [];
  const list = [
    ...(loadout.infusions ?? none),
    ...powers.flatMap((power) => {
      const level = powerLevel(loadout, power.id);
      return level && power.infusion ? [power.infusion(level)] : [];
    }),
  ];
  const result = list.length ? list : none;
  cache.set(loadout, result);
  return result;
}

import type { CombatMatch } from '#game/combat/combat-match.ts';
import type { HeroStats } from '#game/heroes/hero-definition.ts';
import type { HeroId } from '#game/heroes/hero-id.ts';

/**
 * The match a mode lends the FX review to measure skills in. The review reads damage, range and
 * timing under that mode's ground, sight and hit rules.
 */
export interface FxArena {
  /** The furthest forward a combatant may stand, in the match's frame. */
  readonly frontZ: number;
  /** A fresh match of two against two. `stats` replaces the stats of the given slots. */
  createMatch(
    lineup: readonly HeroId[],
    stats?: Readonly<Partial<Record<number, Partial<HeroStats>>>>,
  ): CombatMatch;
}

/** Loads the arena when the first measurement runs. */
export type LoadFxArena = () => Promise<FxArena>;

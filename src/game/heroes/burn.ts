import type { HitRule } from '../combat/attack-rule.ts';
import type { CombatTarget, Skill } from '../combat/combat-state.ts';
import { authoredCombatHz } from '../session/tick-time.ts';
import type { HeroCombat } from './hero-definition.ts';

/** A target set alight: it takes one hit a second until `remaining` runs out. */
export interface BurnMark {
  readonly target: CombatTarget;
  readonly started: number;
  next: number;
  remaining: number;
}

/**
 * Set `target` alight at `tick` for `pulses` hits, one a second. A new flame replaces the one
 * already on it, so the burn starts again rather than stacking.
 */
export function ignite(
  burns: readonly BurnMark[],
  target: CombatTarget,
  tick: number,
  pulses: number,
): BurnMark[] {
  return [
    ...burns.filter((burn) => burn.target !== target),
    { target, started: tick, next: tick + authoredCombatHz, remaining: pulses },
  ];
}

/**
 * Strike every burning target whose second has come with `hit`, counted to `skill`. The burns
 * that went out, or whose target is gone, are left out of the result.
 */
export function burnDown(
  c: HeroCombat,
  burns: readonly BurnMark[],
  hit: HitRule,
  skill: Skill,
): BurnMark[] {
  return burns.filter((burn) => {
    if (!c.position(burn.target)) return false;
    if (c.tick() >= burn.next) {
      c.strike(burn.target, hit, skill);
      burn.next += authoredCombatHz;
      burn.remaining--;
    }
    return burn.remaining > 0;
  });
}

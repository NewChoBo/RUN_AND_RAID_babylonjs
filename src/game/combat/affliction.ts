import type { HitRule } from './attack-rule.ts';
import type { CombatElement } from './element.ts';
import type { CombatTarget, Skill } from './combat-state.ts';

/**
 * Damage over time that a combatant keeps on a target: a burn, later a poison. The combatant
 * that made it holds it, so it can sit on any target, the objective too, and the hits count as
 * that combatant's.
 */
export interface Affliction {
  /** Its source, such as `flare:burn`. A new one from the same source replaces the old. */
  readonly key: string;
  readonly target: CombatTarget;
  readonly element: CombatElement;
  /** The skill its hits count to. Undefined when a basic attack left it. */
  readonly skill?: Skill;
  /** The damage of one hit before the target's defenses. */
  readonly amount: number;
  readonly hit: HitRule;
  readonly started: number;
  readonly everyTicks: number;
  next: number;
  remaining: number;
}

export type AfflictionStart = Omit<Affliction, 'started' | 'next' | 'remaining'> & {
  /** How many hits it deals. */
  readonly pulses: number;
};

/** Start `start` at `tick`: its first hit lands one interval later. */
export function afflict(
  list: readonly Affliction[],
  { pulses, ...start }: AfflictionStart,
  tick: number,
): Affliction[] {
  return [
    ...list.filter((held) => held.key !== start.key || held.target !== start.target),
    { ...start, started: tick, next: tick + start.everyTicks, remaining: pulses },
  ];
}

/** The hit an affliction deals: no infusion rides on it and a basic attack's guard lets it by. */
export function lingeringHit(powerScale: number): HitRule {
  return { powerScale, recurring: true, lingering: true };
}

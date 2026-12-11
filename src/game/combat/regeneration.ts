/**
 * How a combatant regains health on its own: always a little, faster once it has gone a while
 * without taking damage. docs/architecture/COMBAT.md#피해-계산
 */
export interface Regeneration {
  /** Share of full health regained each second, in percent. Gear raises it by its regen percent. */
  readonly percentPerSecond: number;
  /** Seconds without taking damage, shielded or not, before the rest multiplier applies. */
  readonly restAfterSeconds: number;
  /** How many times faster a resting combatant regains health. */
  readonly restMultiplier: number;
  /** Allies within `radius` metres also regain this share of this combatant's own regeneration. */
  readonly aura?: { readonly share: number; readonly radius: number };
}

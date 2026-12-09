import { fromLegacyHealth } from '../combat/health-units.ts';
import type { CombatMatch } from '../combat/combat-match.ts';
import { steerMonster } from './monster-steering.ts';
import type { FlowField } from '../terrain/flow-field.ts';

/** A slime's body and bite. Where it appears, what it chases and when it returns are the mode's. */
export const slime = {
  hp: fromLegacyHealth(48),
  damage: fromLegacyHealth(9),
  speed: 3.4,
  reach: 1.65,
  windupSeconds: 0.45,
  targetHeight: 0.75,
  cycleSeconds: 1.35,
} as const;

/**
 * Close on the combatant in `prey` and stand still while a bite winds up. `runSpeed` is how
 * far full steering carries a body on this ground, in metres per second.
 */
export function steerSlime(
  match: CombatMatch,
  slot: number,
  prey: number,
  runSpeed: number,
  field?: FlowField,
) {
  steerMonster(match, slot, prey, runSpeed, slime, undefined, field);
}

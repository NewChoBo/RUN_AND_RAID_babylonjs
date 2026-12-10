import { CombatMatch } from '../combat/combat-match.ts';
import type { CombatLoadout, CombatModifiers } from '../combat/combat-loadout.ts';
import type { CombatPoint, Team } from '../combat/combat-state.ts';
import { stun } from '../combat/crowd-control.ts';
import { DamageType } from '../combat/damage/damage.ts';

/** Ticks a fallen body stays down: longer than any field. Only its mode brings it back. */
export const FIELD_DORMANT_TICKS = 1e9;

/**
 * A combat match a mode drives: it ends the match on its own terms, brings bodies onto the field
 * and takes them off, moves and heals them, grows the player's skills, and lands hits from the
 * field itself (lightning, a fall) credited to nobody. A survivors run and a mission use it.
 */
export class FieldMatch extends CombatMatch {
  #outcome: { reason: string; winner: Team | 'draw' } | null = null;
  override get result() {
    return this.#outcome;
  }
  /** Stop the match: nothing moves or hits after this tick. */
  end(reason: string, winner: Team | 'draw') {
    this.#outcome ??= { reason, winner };
  }
  /** A hit from the field itself, such as lightning: damage and a stun, credited to nobody. */
  strikeFromArena(
    slot: number,
    amount: number,
    stunSeconds = 0,
    damageType: DamageType = DamageType.physical,
  ) {
    this.enqueueHit({
      from: null,
      // Guards answer it by its damageType: a counter takes a physical slam, an ice shield lightning.
      environmental: true,
      damageType,
      target: slot,
      amount,
      // Crowd control is authored at 30 Hz and converted to the match's rate.
      ...(stunSeconds > 0 && { rule: { control: [stun(Math.round(stunSeconds * 30))] } }),
    });
  }
  /** Replace the fixed modifiers of the combatant in `slot`, such as drain from an augment. */
  setModifiers(slot: number, modifiers: CombatModifiers) {
    const combatant = this.combatantAt(slot);
    if (combatant) (combatant as { modifiers: CombatModifiers }).modifiers = modifiers;
  }
  /** Bring the combatant in `slot` back on the next tick, where the respawn rule places it. */
  summon(slot: number) {
    const combatant = this.combatantAt(slot);
    if (combatant) combatant.respawn = 1;
  }
  /** Take the combatant in `slot` off the field until it is summoned. */
  dismiss(slot: number) {
    const combatant = this.combatantAt(slot);
    if (combatant) combatant.respawn = FIELD_DORMANT_TICKS;
  }
  /** Put a living combatant somewhere else, such as a straggler back near the player. */
  relocate(slot: number, point: CombatPoint) {
    const combatant = this.combatantAt(slot);
    if (combatant && !combatant.respawn) {
      Object.assign(combatant, { x: point.x, z: point.z });
      this.placeOnGround(combatant);
    }
  }
  /** Give back health, never past full. */
  restore(slot: number, amount: number) {
    const combatant = this.combatantAt(slot);
    if (combatant && !combatant.respawn)
      combatant.hp = Math.min(combatant.stats.hp, combatant.hp + amount);
  }
  /** Add rage toward the ultimate, never past full. */
  addRage(slot: number, amount: number) {
    const combatant = this.combatantAt(slot);
    if (combatant && !combatant.respawn) combatant.rage = Math.min(100, combatant.rage + amount);
  }
  /** The player's skills as they have grown on this field. */
  growSkills(slot: number, loadout: CombatLoadout) {
    this.replaceLoadout(slot, loadout);
  }
}

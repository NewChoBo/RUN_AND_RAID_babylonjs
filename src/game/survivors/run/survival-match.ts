import { CombatMatch } from '../../combat/combat-match.ts';
import type { CombatLoadout, CombatModifiers } from '../../combat/combat-loadout.ts';
import type { CombatPoint, Team } from '../../combat/combat-state.ts';
import { stun } from '../../combat/crowd-control.ts';

/** Ticks a fallen monster or player stays down: longer than any run. The run brings it back. */
export const SURVIVAL_DORMANT_TICKS = 1e9;

/**
 * The combat match of a survivors run. Monsters wait in reserved slots and the run brings them
 * onto the field; the arena's lightning lands as hits from nobody; the run ends the match.
 */
export class SurvivalMatch extends CombatMatch {
  #outcome: { reason: string; winner: Team | 'draw' } | null = null;
  override get result() {
    return this.#outcome;
  }
  /** Stop the match: nothing moves or hits after this tick. */
  end(reason: string, winner: Team | 'draw') {
    this.#outcome ??= { reason, winner };
  }
  /** Lightning from the arena: damage and a stun, credited to nobody. */
  strikeFromArena(slot: number, amount: number, stunSeconds = 0) {
    this.enqueueHit({
      from: null,
      // Arena lightning, like the wagon chase's: no counter or ice shield takes it.
      bossLightning: true,
      target: slot,
      amount,
      // Crowd control is authored at 30 Hz and converted to the match's rate.
      ...(stunSeconds > 0 && { rule: { control: [stun(Math.round(stunSeconds * 30))] } }),
    });
  }
  /** Replace the fixed modifiers of the combatant in `slot`, such as drain from an augment. */
  setModifiers(slot: number, modifiers: CombatModifiers) {
    const runner = this.runnerAt(slot);
    if (runner) (runner as { modifiers: CombatModifiers }).modifiers = modifiers;
  }
  /** Bring the combatant in `slot` back on the next tick, where the respawn rule places it. */
  summon(slot: number) {
    const runner = this.runnerAt(slot);
    if (runner) runner.respawn = 1;
  }
  /** Take the combatant in `slot` off the field until it is summoned. */
  dismiss(slot: number) {
    const runner = this.runnerAt(slot);
    if (runner) runner.respawn = SURVIVAL_DORMANT_TICKS;
  }
  /** Put a living combatant somewhere else, such as a straggler back near the player. */
  relocate(slot: number, point: CombatPoint) {
    const runner = this.runnerAt(slot);
    if (runner && !runner.respawn) Object.assign(runner, { x: point.x, z: point.z });
  }
  /** Give back health, never past full. */
  restore(slot: number, amount: number) {
    const runner = this.runnerAt(slot);
    if (runner && !runner.respawn) runner.hp = Math.min(runner.stats.hp, runner.hp + amount);
  }
  /** Add rage toward the ultimate, never past full. */
  addRage(slot: number, amount: number) {
    const runner = this.runnerAt(slot);
    if (runner && !runner.respawn) runner.rage = Math.min(100, runner.rage + amount);
  }
  /** The player's skills as they have grown this run. */
  growSkills(slot: number, loadout: CombatLoadout) {
    this.replaceLoadout(slot, loadout);
  }
}

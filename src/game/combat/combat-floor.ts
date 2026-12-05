import type { CombatGround } from './combat-ground.ts';
import type { Combatant, CombatantView } from './combat-state.ts';
import { combatAirMovementAt, combatantHeight } from './combatant-height.ts';

/** The share of its health a body loses falling into a pit. */
export const pitFallShare = 0.15;

/** The height of a combatant's feet above the map's zero: its floor and its jump or fall. */
export function feetHeight(r: CombatantView, subtick = 0) {
  return r.floor + combatantHeight(r, subtick);
}

/**
 * Keep `r`'s floor with the ground under it, `ground` high, after it moved this tick.
 *
 * - In a jump or fall it keeps the floor it took off from, and lands early on higher ground its
 *   feet come down onto. A knock-up, a leap and a flying dash keep their own arcs.
 * - On its feet it walks up and down edges no higher than `step`, and falls off higher ones.
 *   Ground that rose under it (the end of a leap, a push) lifts it onto that ground.
 */
export function settleOnGround(
  r: Combatant,
  ground: number,
  step: number,
  previousFeet?: number,
  verticalContact?: CombatGround['verticalContact'],
) {
  if (r.leap || r.dash?.aerialVolley || r.launchDuration) return;
  if (previousFeet !== undefined && verticalContact) {
    const feet = feetHeight(r);
    const contact = verticalContact(r, previousFeet, feet);
    if (contact !== undefined) {
      if (feet > previousFeet) {
        r.floor = Math.min(ground, contact);
        combatAirMovementAt(r.tickRate).startFall(r, contact - r.floor, 0);
      } else {
        r.floor = Math.max(ground, contact);
        r.air = null;
        r.jumping = 0;
      }
      return;
    }
  }
  if (r.jumping || r.air) {
    if (ground > r.floor) {
      if (feetHeight(r) <= ground) {
        r.jumping = 0;
        r.air = null;
        r.floor = ground;
      }
      return;
    }
    if (ground < r.floor) {
      // Over lower ground the flight goes on down to it, with the speed it has now.
      const drop = r.floor - ground;
      if (r.air) r.air.height += drop;
      else {
        const height = combatantHeight(r);
        combatAirMovementAt(r.tickRate).startFall(r, height + drop, combatantHeight(r, 1) - height);
      }
      r.floor = ground;
    }
    return;
  }
  if (ground >= r.floor - step) {
    r.floor = ground;
    return;
  }
  // Off an edge too high to step down: fall from the floor it stood on.
  combatAirMovementAt(r.tickRate).startFall(r, r.floor - ground, 0);
  r.floor = ground;
}

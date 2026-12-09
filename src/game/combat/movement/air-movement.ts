import { PAWN_JUMP_BEHAVIOR } from '../../pawn/movement/air-movement.ts';
import { actionLocked } from '../crowd-control.ts';
import type { Combatant, CombatantView } from '../combat-state.ts';
import { combatAirMovementAt } from '../combatant-height.ts';

export const isJetFiring = (combatant: CombatantView) =>
  combatant[PAWN_JUMP_BEHAVIOR]?.isFiring?.(combatant) ?? false;

export function hasAirJump(r: CombatantView) {
  return !!r[PAWN_JUMP_BEHAVIOR]?.canAirJump?.(r);
}

export function canPressJump(r: CombatantView) {
  const jump = r[PAWN_JUMP_BEHAVIOR];
  if (
    r.respawn ||
    r.leap ||
    r.dash ||
    actionLocked(r) ||
    r.jumpLock?.remaining ||
    r.spin?.locksJump
  )
    return false;
  return !r.jumping || hasAirJump(r) || !!jump?.canResume?.(r);
}

/** Press, hold or release the jump. A hero's own jump behaviour takes the place of the standard one. */
export function startJump(r: Combatant, held?: boolean) {
  const jump = r[PAWN_JUMP_BEHAVIOR] ?? combatAirMovementAt(r.tickRate).createJump();
  if (held === false) {
    if (!jump.release) return false;
    jump.release(r);
    return true;
  }
  return canPressJump(r) && jump.press(r, held === true);
}

export function advanceAir(r: Combatant) {
  const advance = r[PAWN_JUMP_BEHAVIOR]?.advance ?? combatAirMovementAt(r.tickRate).advance;
  advance(r);
}

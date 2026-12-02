import { actionLocked } from '../combat/raid-control.ts';
import { RAID_HZ } from '../raid-rules.ts';
import type { RaidRunner, Runner } from '../raid-view.ts';
import { PAWN_JUMP_BEHAVIOR as RAID_JUMP_BEHAVIOR } from '../../pawn/movement/air-movement.ts';
import { standardJumpTicks } from '../../combat/air-timing.ts';
import { combatAirMovementAt as raidAirMovementAt } from '../../combat/combatant-height.ts';

export const RAID_JUMP_TICKS = standardJumpTicks(RAID_HZ);
export { RAID_JUMP_BEHAVIOR };
export const raidAirMovement = raidAirMovementAt(RAID_HZ);
export { raidAirMovementAt };
export const {
  createJump: createRaidJump,
  fixedHeight: jumpHeight,
  startFall: startRaidFall,
} = raidAirMovement;

export const isJetFiring = (runner: RaidRunner) =>
  runner[RAID_JUMP_BEHAVIOR]?.isFiring?.(runner) ?? false;

export function hasAirJump(r: RaidRunner) {
  return !!r[RAID_JUMP_BEHAVIOR]?.canAirJump?.(r);
}

export function canPressJump(r: RaidRunner) {
  const jump = r[RAID_JUMP_BEHAVIOR];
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

export function startRaidJump(r: Runner, held?: boolean) {
  const jump = r[RAID_JUMP_BEHAVIOR] ?? raidAirMovementAt(r.tickRate).createJump();
  if (held === false) {
    if (!jump.release) return false;
    jump.release(r);
    return true;
  }
  return canPressJump(r) && jump.press(r, held === true);
}

export function advanceRaidAir(r: Runner) {
  const advance = r[RAID_JUMP_BEHAVIOR]?.advance ?? raidAirMovementAt(r.tickRate).advance;
  advance(r);
}

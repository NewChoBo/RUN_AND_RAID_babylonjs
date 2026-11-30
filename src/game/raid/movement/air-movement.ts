import { actionLocked } from '../combat/raid-control.ts';
import { RAID_LOCOMOTION } from '../raid-rules.ts';
import type { RaidRunner, Runner } from '../raid-view.ts';
import { createPawnAirMovement, type PawnJumpBehavior } from '../../pawn/movement/air-movement.ts';

export const RAID_JUMP_TICKS = 22;
export const RAID_DOUBLE_JUMP_APEX_METRES = 2 * RAID_LOCOMOTION.jumpApexMetres;
export const RAID_JUMP_BEHAVIOR = Symbol('raid jump behavior');
export type RaidJumpBehavior = PawnJumpBehavior<Runner, RaidRunner>;
export const raidAirMovement = createPawnAirMovement(
  RAID_JUMP_TICKS,
  RAID_LOCOMOTION.jumpApexMetres,
);
export const {
  createJump: createRaidJump,
  fixedHeight: jumpHeight,
  startFall: startRaidFall,
} = raidAirMovement;
const defaultJump = createRaidJump();

export function hasAirJump(r: RaidRunner) {
  return !!r[RAID_JUMP_BEHAVIOR]?.canAirJump?.(r);
}

export function canPressJump(r: RaidRunner) {
  const jump = r[RAID_JUMP_BEHAVIOR];
  if (r.respawn || r.leap || r.dash || actionLocked(r) || jump?.blocked?.(r)) return false;
  return !r.jumping || hasAirJump(r) || !!jump?.canResume?.(r);
}

export function startRaidJump(r: Runner, held?: boolean) {
  const jump = r[RAID_JUMP_BEHAVIOR] ?? defaultJump;
  if (held === false) {
    if (!jump.release) return false;
    jump.release(r);
    return true;
  }
  return canPressJump(r) && jump.press(r, held === true);
}

export function airHeightAfter(r: RaidRunner, ticks: number) {
  return (
    r[RAID_JUMP_BEHAVIOR]?.heightAfter?.(r, ticks) ?? raidAirMovement.ballisticHeight(r.air!, ticks)
  );
}

export function advanceRaidAir(r: Runner) {
  const advance = r[RAID_JUMP_BEHAVIOR]?.advance ?? raidAirMovement.advance;
  advance(r);
}

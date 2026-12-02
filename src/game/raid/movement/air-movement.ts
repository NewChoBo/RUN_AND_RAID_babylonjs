import { actionLocked } from '../combat/raid-control.ts';
import { RAID_HZ, RAID_LOCOMOTION } from '../raid-rules.ts';
import type { RaidRunner, Runner } from '../raid-view.ts';
import {
  createPawnAirMovement,
  PAWN_JUMP_BEHAVIOR as RAID_JUMP_BEHAVIOR,
  type PawnJumpBehavior,
} from '../../pawn/movement/air-movement.ts';
import { createPawnJumpResolver } from '../../pawn/movement/jump-profile.ts';
import { secondsToTicks } from '../../session/tick-time.ts';

export const RAID_JUMP_TICKS = 22;
export const RAID_DOUBLE_JUMP_APEX_METRES = 2 * RAID_LOCOMOTION.jumpApexMetres;
export { RAID_JUMP_BEHAVIOR };
export type RaidJumpBehavior = PawnJumpBehavior<Runner, RaidRunner>;
export const raidJumpTicks = (tickRate: number) =>
  secondsToTicks(RAID_JUMP_TICKS / RAID_HZ, tickRate);
export const raidAirMovement = createPawnAirMovement(
  RAID_JUMP_TICKS,
  RAID_LOCOMOTION.jumpApexMetres,
);
export const {
  createJump: createRaidJump,
  fixedHeight: jumpHeight,
  startFall: startRaidFall,
} = raidAirMovement;
const movementByRate = new Map([[RAID_HZ, raidAirMovement]]);

export function raidAirMovementAt(tickRate: number) {
  const cached = movementByRate.get(tickRate);
  if (cached) return cached;
  const movement = createPawnAirMovement(raidJumpTicks(tickRate), RAID_LOCOMOTION.jumpApexMetres);
  movementByRate.set(tickRate, movement);
  return movement;
}

export const resolveRaidJump = createPawnJumpResolver<Runner, RaidRunner>(raidAirMovementAt);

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

export function airHeightAfter(r: RaidRunner, ticks: number) {
  return (
    r[RAID_JUMP_BEHAVIOR]?.heightAfter?.(r, ticks) ??
    raidAirMovementAt(r.tickRate).ballisticHeight(r.air!, ticks)
  );
}

export function advanceRaidAir(r: Runner) {
  const advance = r[RAID_JUMP_BEHAVIOR]?.advance ?? raidAirMovementAt(r.tickRate).advance;
  advance(r);
}

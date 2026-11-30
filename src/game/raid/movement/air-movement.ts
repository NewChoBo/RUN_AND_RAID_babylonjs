import { actionLocked } from '../combat/raid-control.ts';
import { RAID_LOCOMOTION } from '../raid-rules.ts';
import type { RaidRunner, Runner } from '../raid-view.ts';

export const RAID_JUMP_TICKS = 22;
export const RAID_DOUBLE_JUMP_APEX_METRES = 2 * RAID_LOCOMOTION.jumpApexMetres;
// The implementation and count are runtime details. Keep the JSON view stable for old replays.
export const RAID_JUMP_BEHAVIOR = Symbol('raid jump behavior');
const RAID_AIR_JUMPS = Symbol('raid air jumps');
const impulse = (4 * RAID_LOCOMOTION.jumpApexMetres) / RAID_JUMP_TICKS;
const gravity = (2 * impulse) / RAID_JUMP_TICKS;

export interface AirMovement {
  height: number;
  speed: number;
  elapsed: number;
  /** Legacy replay state only records whether the runner jumped a second time. */
  [RAID_AIR_JUMPS]?: number;
  second: boolean;
  thrust: boolean;
  interrupted?: true;
}

export interface RaidJumpBehavior {
  blocked?(runner: RaidRunner): boolean;
  canAirJump?(runner: RaidRunner): boolean;
  canResume?(runner: RaidRunner): boolean;
  press(runner: Runner, held: boolean): boolean;
  release?(runner: Runner): void;
  reset?(runner: Runner): void;
  advance?(runner: Runner): void;
  heightAfter?(runner: RaidRunner, ticks: number): number | undefined;
}

const defaultJump: RaidJumpBehavior = {
  press(runner) {
    runner.jumping = RAID_JUMP_TICKS;
    return true;
  },
};

function jumpsUsed(air: AirMovement) {
  return air[RAID_AIR_JUMPS] ?? (air.second ? 2 : 1);
}

export function createRaidJump(maxJumps = 1): RaidJumpBehavior {
  if (maxJumps === 1) return defaultJump;
  return {
    canAirJump: (runner) =>
      !!runner.air && !runner.air.interrupted && jumpsUsed(runner.air) < maxJumps,
    press(runner) {
      startAirJump(runner);
      return true;
    },
  };
}

export function hasAirJump(r: RaidRunner) {
  return !!r[RAID_JUMP_BEHAVIOR]?.canAirJump?.(r);
}

export function canPressJump(r: RaidRunner) {
  const jump = r[RAID_JUMP_BEHAVIOR] ?? defaultJump;
  if (r.respawn || r.leap || r.dash || actionLocked(r) || jump.blocked?.(r)) return false;
  return !r.jumping || hasAirJump(r) || !!jump.canResume?.(r);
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

export function startAirJump(r: Runner) {
  const height = r.air?.height ?? 0;
  const used = r.air ? jumpsUsed(r.air) + 1 : 1;
  r.air = {
    height,
    speed: impulse,
    elapsed: 0,
    [RAID_AIR_JUMPS]: used,
    second: used > 1,
    thrust: false,
  };
  r.jumping = flightTicks(height, impulse);
  return r.air;
}

function flightTicks(height: number, speed: number) {
  return Math.ceil((speed + Math.sqrt(speed * speed + 2 * gravity * height)) / gravity - 1e-8);
}

/** Resume gravity on the descending half of the jump pose after a travel skill is interrupted. */
export function startRaidFall(r: Runner, height: number, speed: number) {
  r.air = {
    height,
    speed,
    elapsed: RAID_JUMP_TICKS / 2,
    second: false,
    thrust: false,
    interrupted: true,
  };
  r.jumping = Math.max(1, flightTicks(height, speed));
}

function ballisticHeightAfter(air: AirMovement, ticks: number) {
  return Math.max(0, air.height + air.speed * ticks - (gravity * ticks * ticks) / 2);
}

export function airHeightAfter(r: RaidRunner, ticks: number) {
  return r[RAID_JUMP_BEHAVIOR]?.heightAfter?.(r, ticks) ?? ballisticHeightAfter(r.air!, ticks);
}

export function finishRaidAirTick(r: Runner, height: number, speed: number) {
  const air = r.air!;
  air.height = height;
  air.speed = speed;
  air.elapsed++;
  r.jumping = height > 1e-8 ? Math.max(1, flightTicks(height, speed)) : 0;
  if (!r.jumping) r.air = null;
}

export function advanceBallisticAir(r: Runner) {
  const air = r.air;
  if (air) finishRaidAirTick(r, ballisticHeightAfter(air, 1), air.speed - gravity);
  else if (r.jumping && !r.launchDuration) r.jumping--;
}

export function advanceRaidAir(r: Runner) {
  const advance = r[RAID_JUMP_BEHAVIOR]?.advance ?? advanceBallisticAir;
  advance(r);
}

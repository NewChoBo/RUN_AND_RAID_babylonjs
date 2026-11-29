import { actionLocked } from '../combat/raid-control.ts';
import { RAID_LOCOMOTION } from '../raid-rules.ts';
import type { RaidRunner, Runner } from '../raid-view.ts';

export const RAID_JUMP_TICKS = 22;
export const RAID_DOUBLE_JUMP_APEX_METRES = 2 * RAID_LOCOMOTION.jumpApexMetres;
export const JET_CAPACITY = 60;
export const RAID_JUMP_RULES = Symbol('raid jump rules');

export interface RaidJumpRules {
  readonly doubleJump?: true;
  readonly jet?: true;
  blocked?(runner: RaidRunner): boolean;
}
const impulse = (4 * RAID_LOCOMOTION.jumpApexMetres) / RAID_JUMP_TICKS;
const gravity = (2 * impulse) / RAID_JUMP_TICKS;
const jetCeiling = 5;

export interface AirMovement {
  height: number;
  speed: number;
  elapsed: number;
  second: boolean;
  thrust: boolean;
  interrupted?: true;
}

export function hasAirJump(r: RaidRunner) {
  return !!r[RAID_JUMP_RULES]?.doubleJump && !!r.air && !r.air.second && !r.air.interrupted;
}

export function canPressJump(r: RaidRunner) {
  if (r.respawn || r.leap || r.dash || actionLocked(r) || r[RAID_JUMP_RULES]?.blocked?.(r))
    return false;
  if (!r.jumping) return true;
  if (!r.air) return false;
  return hasAirJump(r) || (r.jetFuel !== undefined && r.jetFuel > 0);
}

export function startRaidJump(r: Runner, held: boolean) {
  if (!canPressJump(r)) return false;
  if (!r[RAID_JUMP_RULES]?.doubleJump && r.jetFuel === undefined) {
    r.jumping = RAID_JUMP_TICKS;
    return true;
  }
  if (r.air && r.jetFuel !== undefined) {
    if (!held) return false;
    r.air.thrust = true;
    return true;
  }
  const height = r.air?.height ?? 0;
  r.air = {
    height,
    speed: impulse,
    elapsed: 0,
    second: !!r.air,
    thrust: held && r.jetFuel !== undefined,
  };
  r.jumping = flightTicks(height, impulse);
  return true;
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

export function isJetFiring(r: RaidRunner) {
  return !!r.air?.thrust && !!r.jetFuel && !actionLocked(r) && r.air.speed <= 0.12;
}

export function airHeightAfter(r: RaidRunner, ticks: number) {
  const air = r.air!;
  if (isJetFiring(r)) return Math.min(jetCeiling, air.height + 0.12 * ticks);
  return Math.max(0, air.height + air.speed * ticks - (gravity * ticks * ticks) / 2);
}

/** Advance once on the authoritative tick. A released engine can be fired again before landing. */
export function advanceRaidAir(r: Runner) {
  const air = r.air;
  if (!air) {
    if (r.jetFuel !== undefined && !r.jumping) r.jetFuel = Math.min(JET_CAPACITY, r.jetFuel + 0.5);
    if (r.jumping && !r.launchDuration) r.jumping--;
    return;
  }
  if (actionLocked(r)) air.thrust = false;
  const burn = isJetFiring(r);
  air.height = airHeightAfter(r, 1);
  air.speed = burn ? (air.height < jetCeiling ? 0.12 : 0) : air.speed - gravity;
  air.elapsed++;
  if (burn) r.jetFuel = Math.max(0, r.jetFuel! - 1);
  r.jumping = air.height > 1e-8 ? Math.max(1, flightTicks(air.height, air.speed)) : 0;
  if (!r.jumping) r.air = null;
}

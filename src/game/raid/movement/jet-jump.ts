import { actionLocked } from '../combat/raid-control.ts';
import type { RaidRunner } from '../raid-view.ts';
import {
  advanceBallisticAir,
  finishRaidAirTick,
  startAirJump,
  type RaidJumpBehavior,
} from './air-movement.ts';

export const JET_CAPACITY = 60;
const liftPerTick = 0.12;
const ceiling = 5;
const rechargePerTick = 0.5;

export function isJetFiring(runner: RaidRunner) {
  return (
    !!runner.air?.thrust &&
    !!runner.jetFuel &&
    !actionLocked(runner) &&
    runner.air.speed <= liftPerTick
  );
}

function jetHeightAfter(runner: RaidRunner, ticks: number) {
  if (isJetFiring(runner)) return Math.min(ceiling, runner.air!.height + liftPerTick * ticks);
}

export const raidJetJump: RaidJumpBehavior = {
  canResume: (runner) => !!runner.air && (runner.jetFuel ?? 0) > 0,
  reset(runner) {
    runner.jetFuel = JET_CAPACITY;
  },
  press(runner, held) {
    if (runner.air && !held) return false;
    const air = runner.air ?? startAirJump(runner);
    air.thrust = held;
    return true;
  },
  release(runner) {
    if (runner.air) runner.air.thrust = false;
  },
  heightAfter: jetHeightAfter,
  advance(runner) {
    if (!runner.air && !runner.jumping && runner.jetFuel !== undefined)
      runner.jetFuel = Math.min(JET_CAPACITY, runner.jetFuel + rechargePerTick);
    if (runner.air && actionLocked(runner)) runner.air.thrust = false;
    const height = jetHeightAfter(runner, 1);
    if (height === undefined) {
      advanceBallisticAir(runner);
      return;
    }
    runner.jetFuel = Math.max(0, runner.jetFuel! - 1);
    finishRaidAirTick(runner, height, height < ceiling ? liftPerTick : 0);
  },
};

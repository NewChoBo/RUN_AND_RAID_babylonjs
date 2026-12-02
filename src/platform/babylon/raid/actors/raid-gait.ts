import {
  raidGroundRunSpeed,
  raidRoadTravel,
  raidRunnerPositionAfter,
} from '#game/raid/movement/runner-motion.ts';
import type { RaidRunner } from '#game/raid/raid-view.ts';

export function raidGaitCycle(
  runSeconds: number,
  takeSeconds: number,
  brake: number,
  side: number,
) {
  const pace = raidGroundRunSpeed(brake, side) / raidGroundRunSpeed(0, side);
  return Math.max(takeSeconds, runSeconds / pace);
}

/** The chase uses road-relative pace with a forward stride, including when aim turns the rig. */
export function raidGaitMovement(runner: RaidRunner, attacking = false) {
  const next = raidRunnerPositionAfter(runner, 1);
  const x = next.x - runner.x;
  const z = next.z - runner.z;
  const road = attacking ? 0 : raidRoadTravel(1, runner.tickRate);
  return Math.hypot(x, z + road) * runner.tickRate >= 0.05;
}

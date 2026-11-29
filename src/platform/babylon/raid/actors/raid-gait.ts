import { raidGroundRunSpeed } from '../../../../game/raid/movement/runner-motion.ts';

export function raidGaitCycle(
  runSeconds: number,
  takeSeconds: number,
  brake: number,
  side: number,
) {
  const pace = raidGroundRunSpeed(brake, side) / raidGroundRunSpeed(0, side);
  return Math.max(takeSeconds, runSeconds / pace);
}

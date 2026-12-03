import {
  selectMotionPlayback,
  type MotionFrame,
  type MotionGait,
  type MotionPlayback,
} from './combat-motion.ts';

/** A mode with free movement may blend an attack over a stationary lower body. */
export function selectFreeMovementPlayback(
  frame: MotionFrame,
  gait?: MotionGait,
): MotionPlayback | undefined {
  if (frame.pose && frame.stride && !gait) return { pose: frame.pose, plantFeet: true };
  return selectMotionPlayback(frame, gait);
}

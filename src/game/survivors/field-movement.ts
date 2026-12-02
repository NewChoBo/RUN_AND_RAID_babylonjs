export const SURVIVAL_FIELD_SIZE = 120;
export const SURVIVAL_TICK_RATE = 30;
export const SURVIVAL_MOVE_SPEED = 7;
const edge = SURVIVAL_FIELD_SIZE / 2 - 1;

export interface SurvivalPosition {
  x: number;
  z: number;
}

export function boundSurvivalPoint({ x, z }: SurvivalPosition): SurvivalPosition {
  return { x: Math.max(-edge, Math.min(edge, x)), z: Math.max(-edge, Math.min(edge, z)) };
}

/** Move one tick along the field, preserving speed on diagonals and sliding at the edge. */
export function moveSurvivor(
  position: SurvivalPosition,
  input: SurvivalPosition,
  speedScale = 1,
  tickRate = SURVIVAL_TICK_RATE,
) {
  const step =
    (SURVIVAL_MOVE_SPEED * speedScale) / (tickRate * Math.max(1, Math.hypot(input.x, input.z)));
  return boundSurvivalPoint({ x: position.x + input.x * step, z: position.z + input.z * step });
}

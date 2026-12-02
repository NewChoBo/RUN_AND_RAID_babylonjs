export const SURVIVAL_FIELD_SIZE = 120;
export const SURVIVAL_TICK_RATE = 30;
const speed = 7;
const edge = SURVIVAL_FIELD_SIZE / 2 - 1;

export interface SurvivalPosition {
  x: number;
  z: number;
}

/** Move one tick along the field, preserving speed on diagonals and sliding at the edge. */
export function moveSurvivor(position: SurvivalPosition, input: SurvivalPosition) {
  const step = speed / (SURVIVAL_TICK_RATE * Math.max(1, Math.hypot(input.x, input.z)));
  return {
    x: Math.max(-edge, Math.min(edge, position.x + input.x * step)),
    z: Math.max(-edge, Math.min(edge, position.z + input.z * step)),
  };
}

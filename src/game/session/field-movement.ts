export const OPEN_FIELD_SIZE = 120;
export const FIELD_TICK_RATE = 30;
export const FIELD_MOVE_SPEED = 7;
const edge = OPEN_FIELD_SIZE / 2 - 1;

export interface FieldPoint {
  x: number;
  z: number;
}

export function boundFieldPoint({ x, z }: FieldPoint): FieldPoint {
  return { x: Math.max(-edge, Math.min(edge, x)), z: Math.max(-edge, Math.min(edge, z)) };
}

/** Move one tick along the field, preserving speed on diagonals and sliding at the edge. */
export function moveOnField(
  position: FieldPoint,
  input: FieldPoint,
  speedScale = 1,
  tickRate = FIELD_TICK_RATE,
) {
  const step =
    (FIELD_MOVE_SPEED * speedScale) / (tickRate * Math.max(1, Math.hypot(input.x, input.z)));
  return boundFieldPoint({ x: position.x + input.x * step, z: position.z + input.z * step });
}

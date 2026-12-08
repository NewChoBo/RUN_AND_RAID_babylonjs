export const quarterOffset = { x: -7, y: 13, z: -11 } as const;
const horizontal = Math.hypot(quarterOffset.x, quarterOffset.z);
const forwardX = -quarterOffset.x / horizontal;
const forwardZ = -quarterOffset.z / horizontal;

/** Translate a direction in the quarter-view viewport to the field's X/Z plane. */
export function quarterDirection(right: number, up: number) {
  return { x: forwardZ * right + forwardX * up, z: forwardZ * up - forwardX * right };
}

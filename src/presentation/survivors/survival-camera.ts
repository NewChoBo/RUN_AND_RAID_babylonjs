export const survivalCameraOffset = { x: -7, y: 13, z: -11 } as const;
export const survivalCameraFov = 0.68;

const length = Math.hypot(survivalCameraOffset.x, survivalCameraOffset.z);
const forwardX = -survivalCameraOffset.x / length;
const forwardZ = -survivalCameraOffset.z / length;

export function survivalFieldDirection(right: number, up: number) {
  return { x: forwardZ * right + forwardX * up, z: forwardZ * up - forwardX * right };
}

import type { CameraPose, PerspectiveLens } from '@run-and-raid/engine-core/camera.ts';

const offset = { x: -7, y: 13, z: -11 } as const;
export const survivalCameraLens = { fov: 0.68, near: 0.2, far: 100 } satisfies PerspectiveLens;

const length = Math.hypot(offset.x, offset.z);
const forwardX = -offset.x / length;
const forwardZ = -offset.z / length;

export function survivalCameraPose(
  { x, z }: { x: number; z: number },
  modelHeight: number,
  /** Height of the ground the hero stands on: the camera rises onto platforms with it. */
  floor = 0,
): CameraPose {
  const y = floor + modelHeight * 0.42;
  return {
    look: { x, y, z },
    eye: { x: x + offset.x, y: y + offset.y, z: z + offset.z },
  };
}

export function survivalFieldDirection(right: number, up: number) {
  return { x: forwardZ * right + forwardX * up, z: forwardZ * up - forwardX * right };
}

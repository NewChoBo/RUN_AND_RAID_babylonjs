import type { CameraPose, PerspectiveLens } from '@run-and-raid/engine-core/camera.ts';

import { quarterOffset as offset } from '../terrain/quarter-view.ts';
export { quarterDirection as survivalFieldDirection } from '../terrain/quarter-view.ts';
export const survivalCameraLens = { fov: 0.68, near: 0.2, far: 100 } satisfies PerspectiveLens;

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

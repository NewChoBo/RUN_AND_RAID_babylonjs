import type { Vec3 } from '../vec3.ts';
import {
  composeMat4,
  multiplyMat4,
  transformPoint,
  yawPitchRollQuat,
  type Mat4,
} from './matrix.ts';

/**
 * Where points in a bone's own space and units stand in the world, given where the driver posed
 * the bone (`boneWorld`): `EngineStage.bonePoints` and the live head of a `TrailHead`.
 */
export function bonePoints(boneWorld: Mat4, points: readonly Vec3[]): Vec3[] {
  return points.map((point) => transformPoint(boneWorld, point));
}

/** A shape's place in the space of the bone it hangs on, as `ShapeDraw` gives it with a socket. */
export interface SocketPlacement {
  readonly center: Vec3;
  readonly size: Vec3;
  readonly yaw: number;
  readonly pitch?: number;
  readonly roll?: number;
}

/**
 * The world matrix of a shape hung on a bone (`ShapeDraw.socket`): its turn, size and centre in the
 * bone's space, then the bone's own world matrix, as a child node of the bone would stand.
 */
export function socketWorld(boneWorld: Mat4, { center, size, yaw, pitch, roll }: SocketPlacement) {
  return multiplyMat4(boneWorld, composeMat4(center, yawPitchRollQuat(yaw, pitch, roll), size));
}

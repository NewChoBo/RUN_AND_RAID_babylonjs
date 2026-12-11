import type { Vec3 } from '../vec3.ts';
import {
  axisAngleQuat,
  invertMat4,
  multiplyQuat,
  transformDirection,
  transformPoint,
  type Mat4,
  type Quat,
} from './matrix.ts';

/** How far behind the farthest vertex a vertex may sit and still count toward the front face. */
const rimDepth = 0.008;

/**
 * The middle of a part's front face: the mean of its vertices within a few millimetres of the
 * farthest along +Z, in the space the vertices are given in. Undefined with no vertices.
 */
export function partFront(vertices: readonly Vec3[]): Vec3 | undefined {
  let reach = -Infinity;
  for (const vertex of vertices) reach = Math.max(reach, vertex.z);
  const rim = vertices.filter((vertex) => reach - vertex.z <= rimDepth);
  if (!rim.length) return;
  let [x, y, z] = [0, 0, 0];
  for (const vertex of rim) [x, y, z] = [x + vertex.x, y + vertex.y, z + vertex.z];
  return { x: x / rim.length, y: y / rim.length, z: z / rim.length };
}

/**
 * A part bound to turn on its mount (`ModelSpec.aims`). `pivot` is where it turns, in the mount's
 * space; the axes are the model's up, forward and right in the mount's space as it stood when
 * bound.
 */
export interface PartAimBinding {
  readonly pivot: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
  readonly right: Vec3;
}

const normalize = ({ x, y, z }: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length };
};
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;

/**
 * Bind a part in the pose the model loaded in, its node unturned at the origin. `mountWorld` is
 * where its mount stands and `front` the middle of the part's front face (`partFront`), both in
 * world space. The part turns about that point set back to the plane z = 0 of the model, as a gun
 * turns on its mount. Undefined when the mount flattens space.
 */
export function bindPartAim(mountWorld: Mat4, front: Vec3): PartAimBinding | undefined {
  const inverse = invertMat4(mountWorld);
  if (!inverse) return;
  const up = normalize(transformDirection(inverse, { x: 0, y: 1, z: 0 }));
  const forward = normalize(transformDirection(inverse, { x: 0, y: 0, z: 1 }));
  return {
    pivot: transformPoint(inverse, { x: front.x, y: front.y, z: 0 }),
    up,
    forward,
    right: normalize(cross(up, forward)),
  };
}

/**
 * The turn of a bound part's pivot, in its mount's space, that points the part's forward axis at
 * `target` in the world: first about the mount's up axis, then up or down about its right axis.
 * `mountWorld` is where the mount stands now. A mount that flattens space leaves it unturned.
 */
export function aimPartTurn(binding: PartAimBinding, mountWorld: Mat4, target: Vec3): Quat {
  const inverse = invertMat4(mountWorld);
  if (!inverse) return { x: 0, y: 0, z: 0, w: 1 };
  const at = transformPoint(inverse, target);
  const local = { x: at.x - binding.pivot.x, y: at.y - binding.pivot.y, z: at.z - binding.pivot.z };
  const x = dot(local, binding.right);
  const z = dot(local, binding.forward);
  const turn = axisAngleQuat(binding.up, Math.atan2(x, z));
  const tip = axisAngleQuat(binding.right, -Math.atan2(dot(local, binding.up), Math.hypot(x, z)));
  return multiplyQuat(turn, tip);
}

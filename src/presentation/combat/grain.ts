import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/**
 * The grain of an effect follows what the effect does. Something that travels is streaked along
 * its travel, something that turns trails behind its turn, and something that bursts is rayed
 * outward. docs/architecture/FX.md lists which effect does which.
 *
 * A turn has one sense everywhere: `clockwise` is clockwise seen from above, which is a yaw that
 * grows, from ahead (+Z) round to the right (+X). A point at angle `a` on such a circle is
 * `(sin a, cos a)` in X and Z.
 */
export type Turn = 1 | -1;
export const clockwise: Turn = 1;
export const anticlockwise: Turn = -1;

/**
 * The turn in the picture that lays a sprite's upward grain along a direction in the world, for
 * a viewer at `eye` looking at `look`. Counterclockwise in the picture is positive, as a sprite's
 * `rotation` is. A direction straight toward or away from the viewer has no lie in the picture,
 * and the grain stays upright.
 */
export function screenTurn(eye: Vec3, look: Vec3, along: Vec3) {
  const depth = Math.hypot(look.x - eye.x, look.y - eye.y, look.z - eye.z) || 1;
  const toward = {
    x: (look.x - eye.x) / depth,
    y: (look.y - eye.y) / depth,
    z: (look.z - eye.z) / depth,
  };
  const level = Math.hypot(toward.x, toward.z) || 1;
  // The picture's right and up, in the world.
  const right = { x: toward.z / level, z: -toward.x / level };
  const up = {
    x: (-toward.x * toward.y) / level,
    y: (toward.x * toward.x + toward.z * toward.z) / level,
    z: (-toward.z * toward.y) / level,
  };
  const across = along.x * right.x + along.z * right.z;
  const upward = along.x * up.x + along.y * up.y + along.z * up.z;
  return Math.hypot(across, upward) < 1e-6 ? 0 : Math.atan2(-across, upward);
}

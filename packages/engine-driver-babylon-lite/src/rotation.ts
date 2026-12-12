import { yawPitchRollQuat } from '@run-and-raid/engine-core/rig/matrix.ts';

interface QuaternionTarget {
  set(x: number, y: number, z: number, w: number): void;
}

/**
 * Turn like a game node (`yawPitchRollQuat`). Babylon's left-handed space is the game's, so the
 * angles carry over as they are.
 */
export function setYawPitchRoll(target: QuaternionTarget, yaw: number, pitch = 0, roll = 0) {
  const { x, y, z, w } = yawPitchRollQuat(yaw, pitch, roll);
  target.set(x, y, z, w);
}

/**
 * Face a quad's front along the camera's view `(dx, dy, dz)`, turned `rotation` in the screen
 * plane from the right toward the top, as the contract's sprite turns. Returns the yaw and pitch.
 */
export function setScreenFacing(
  target: QuaternionTarget,
  dx: number,
  dy: number,
  dz: number,
  rotation: number,
) {
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.atan2(-dy, Math.hypot(dx, dz));
  // A roll about the view takes the quad's right toward its top.
  setYawPitchRoll(target, yaw, pitch, rotation);
  return { yaw, pitch };
}

/** The turn that carries +Y onto the unit vector `(x, y, z)`. */
export function setUpTo(target: QuaternionTarget, x: number, y: number, z: number) {
  // The half-way vector between +Y and the direction gives the quaternion directly.
  const w = 1 + y;
  if (w < 1e-6) {
    target.set(1, 0, 0, 0);
    return;
  }
  const length = Math.hypot(z, w, x);
  // cross((0,1,0), (x,y,z)) = (z, 0, -x)
  target.set(z / length, 0, -x / length, w / length);
}

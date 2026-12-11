import type { Vec3 } from '../vec3.ts';

/**
 * A 4×4 affine matrix in game space, column by column: `m[12..14]` is the translation and a point
 * goes to `m × (x, y, z, 1)`. Babylon's `Matrix.m`, Lite's `worldMatrix` and a glTF `matrix` are
 * all laid out this way.
 */
export type Mat4 = ArrayLike<number>;

/** A rotation as a unit quaternion. Its product follows Hamilton: `a × b` turns by `b`, then `a`. */
export type Quat = Readonly<{ x: number; y: number; z: number; w: number }>;

export const identityQuat: Quat = { x: 0, y: 0, z: 0, w: 1 };

/** `a × b`: what `b` does, then what `a` does. */
export function multiplyMat4(a: Mat4, b: Mat4): Float32Array {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++)
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[column * 4 + k]!;
      out[column * 4 + row] = sum;
    }
  return out;
}

/** The inverse of an affine matrix, or undefined when it flattens space. */
export function invertMat4(m: Mat4): Float32Array | undefined {
  const [a, d, h] = [m[0]!, m[1]!, m[2]!];
  const [b, f, i] = [m[4]!, m[5]!, m[6]!];
  const [c, g, j] = [m[8]!, m[9]!, m[10]!];
  const [x, y, z] = [m[12]!, m[13]!, m[14]!];
  const [A, B, C] = [f * j - g * i, g * h - d * j, d * i - f * h];
  const determinant = a * A + b * B + c * C;
  if (Math.abs(determinant) < 1e-12) return undefined;
  const s = 1 / determinant;
  const r = [
    A * s,
    B * s,
    C * s,
    (c * i - b * j) * s,
    (a * j - c * h) * s,
    (b * h - a * i) * s,
    (b * g - c * f) * s,
    (c * d - a * g) * s,
    (a * f - b * d) * s,
  ] as const;
  return Float32Array.of(
    r[0],
    r[1],
    r[2],
    0,
    r[3],
    r[4],
    r[5],
    0,
    r[6],
    r[7],
    r[8],
    0,
    -(r[0] * x + r[3] * y + r[6] * z),
    -(r[1] * x + r[4] * y + r[7] * z),
    -(r[2] * x + r[5] * y + r[8] * z),
    1,
  );
}

/** Where `m` carries the point `p`. */
export function transformPoint(m: Mat4, { x, y, z }: Vec3): Vec3 {
  return {
    x: m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    y: m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    z: m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
  };
}

/** Where `m` turns the direction `v`, leaving out its translation. */
export function transformDirection(m: Mat4, { x, y, z }: Vec3): Vec3 {
  return {
    x: m[0]! * x + m[4]! * y + m[8]! * z,
    y: m[1]! * x + m[5]! * y + m[9]! * z,
    z: m[2]! * x + m[6]! * y + m[10]! * z,
  };
}

/** `translate(position) × rotate(rotation) × scale(scale)`. */
export function composeMat4(position: Vec3, q: Quat, scale: Vec3): Float32Array {
  const [xx, yy, zz] = [q.x * q.x, q.y * q.y, q.z * q.z];
  const [xy, xz, yz] = [q.x * q.y, q.x * q.z, q.y * q.z];
  const [wx, wy, wz] = [q.w * q.x, q.w * q.y, q.w * q.z];
  return Float32Array.of(
    (1 - 2 * (yy + zz)) * scale.x,
    2 * (xy + wz) * scale.x,
    2 * (xz - wy) * scale.x,
    0,
    2 * (xy - wz) * scale.y,
    (1 - 2 * (xx + zz)) * scale.y,
    2 * (yz + wx) * scale.y,
    0,
    2 * (xz + wy) * scale.z,
    2 * (yz - wx) * scale.z,
    (1 - 2 * (xx + yy)) * scale.z,
    0,
    position.x,
    position.y,
    position.z,
    1,
  );
}

/**
 * The turn of a game node: `roll` about its forward axis, then `pitch` tipping its top forward,
 * then `yaw` about the vertical. Babylon's `rotation.set(pitch, yaw, roll)` turns the same way.
 */
export function yawPitchRollQuat(yaw: number, pitch = 0, roll = 0): Quat {
  const [sy, cy] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
  const [sp, cp] = [Math.sin(pitch / 2), Math.cos(pitch / 2)];
  const [sr, cr] = [Math.sin(roll / 2), Math.cos(roll / 2)];
  return {
    x: cy * sp * cr + sy * cp * sr,
    y: sy * cp * cr - cy * sp * sr,
    z: cy * cp * sr - sy * sp * cr,
    w: cy * cp * cr + sy * sp * sr,
  };
}

/** A turn of `angle` about `axis`, which need not be of unit length. */
export function axisAngleQuat(axis: Vec3, angle: number): Quat {
  const length = Math.hypot(axis.x, axis.y, axis.z) || 1;
  const s = Math.sin(angle / 2) / length;
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) };
}

/** `a × b`: the turn `b`, then the turn `a`. */
export function multiplyQuat(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

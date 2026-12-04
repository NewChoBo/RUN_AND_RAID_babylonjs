import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';

/**
 * A rotation as a node or a shape of a frame takes it: `roll` about the forward axis, then
 * `pitch` tipping the top forward, then `yaw`.
 */
export interface Turn {
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
}

/** A rotation as three rows. It turns a column vector of game space. */
export type Rotation = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

export function pitchRotation(angle: number): Rotation {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return [
    [1, 0, 0],
    [0, cos, -sin],
    [0, sin, cos],
  ];
}

export function yawRotation(angle: number): Rotation {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return [
    [cos, 0, sin],
    [0, 1, 0],
    [-sin, 0, cos],
  ];
}

export function rollRotation(angle: number): Rotation {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  return [
    [cos, -sin, 0],
    [sin, cos, 0],
    [0, 0, 1],
  ];
}

/** One rotation for several: the last is applied first, as children under parents. */
export function composeRotations(first: Rotation, ...rest: readonly Rotation[]): Rotation {
  let product = first;
  for (const next of rest) {
    const row = (r: 0 | 1 | 2) =>
      [0, 1, 2].map(
        (column) =>
          product[r][0] * next[0][column]! +
          product[r][1] * next[1][column]! +
          product[r][2] * next[2][column]!,
      ) as unknown as Rotation[0];
    product = [row(0), row(1), row(2)];
  }
  return product;
}

export function rotatePoint(rotation: Rotation, { x, y, z }: Vec3): Vec3 {
  const [a, b, c] = rotation;
  return {
    x: a[0] * x + a[1] * y + a[2] * z,
    y: b[0] * x + b[1] * y + b[2] * z,
    z: c[0] * x + c[1] * y + c[2] * z,
  };
}

/** The yaw, pitch and roll that make up a rotation. */
export function turnOf(rotation: Rotation): Turn {
  return {
    yaw: Math.atan2(rotation[0][2], rotation[2][2]),
    pitch: Math.asin(Math.max(-1, Math.min(1, -rotation[1][2]))),
    roll: Math.atan2(rotation[1][0], rotation[1][1]),
  };
}

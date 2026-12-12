export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export const clamp01 = (value: number) => clamp(value, 0, 1);

export const planarDistance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** Cubic interpolation weight. The caller decides whether to bound the fraction. */
export const smoothstep = (fraction: number) => fraction * fraction * (3 - 2 * fraction);

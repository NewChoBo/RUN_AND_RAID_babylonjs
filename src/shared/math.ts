export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/** Cubic interpolation weight. The caller decides whether to bound the fraction. */
export const smoothstep = (fraction: number) => fraction * fraction * (3 - 2 * fraction);

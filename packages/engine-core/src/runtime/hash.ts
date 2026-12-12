/**
 * A repeatable value in [0, 1) for a pair of numbers, so the same pattern is drawn every time.
 * `Math.sin` may differ in its last bits between JavaScript engines, so use this only for looks,
 * never for a rule of the match.
 */
export function hash01(a: number, b: number) {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

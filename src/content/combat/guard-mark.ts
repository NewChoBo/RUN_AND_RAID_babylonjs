import type { GuardMarkStyle } from './hero-fx/types.ts';

/** A blade held up to block: two thin lines of steel crossing at the chest. */
export const bladeGuard = {
  color: '#fff1cf',
  glintColor: '#ffffff',
  strokes: 2,
  // Wide enough that its ends show past the body from behind.
  radius: 0.9,
  halfAngle: 1.45,
  height: 1.3,
  lean: 1,
  spacing: 0.06,
  width: 0.07,
  opacity: 1,
  glintWidth: 0.9,
  shimmerTicks: 4,
} as const satisfies GuardMarkStyle;

/** A shield braced in front: three broad level bands, one above another. */
export const shieldGuard = {
  color: '#ffd9a0',
  glintColor: '#fff4dc',
  strokes: 3,
  radius: 0.9,
  halfAngle: 1.45,
  height: 1.2,
  lean: 0.08,
  spacing: 0.3,
  width: 0.05,
  opacity: 0.7,
  glintWidth: 1,
  shimmerTicks: 6,
} as const satisfies GuardMarkStyle;

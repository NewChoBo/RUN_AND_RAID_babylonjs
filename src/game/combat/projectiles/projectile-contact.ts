import type { PawnPosition } from '../../pawn/pawn.ts';

export interface ShotDirection {
  dx: number;
  dz: number;
  /** Vertical metres per horizontal metre for a freely aimed shot. */
  slope?: number;
}

export function unitDirection(dx: number, dz: number): ShotDirection | null {
  const length = Math.hypot(dx, dz);
  return Number.isFinite(length) && length > 0.000001 ? { dx: dx / length, dz: dz / length } : null;
}

export function directionFromYaw(yaw: number): ShotDirection {
  return { dx: Math.sin(yaw), dz: Math.cos(yaw) };
}

export function pointAlongDirection(
  from: Readonly<PawnPosition>,
  direction: ShotDirection,
  metres: number,
): PawnPosition {
  return { x: from.x + direction.dx * metres, z: from.z + direction.dz * metres };
}

/** First contact in [0, 1], in the frame of the moving target ellipse. */
export function sweptEllipseContact(
  x: number,
  z: number,
  dx: number,
  dz: number,
  halfWidth: number,
  halfDepth: number,
) {
  x /= halfWidth;
  z /= halfDepth;
  dx /= halfWidth;
  dz /= halfDepth;
  const c = x * x + z * z - 1;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  const b = x * dx + z * dz;
  const discriminant = b * b - a * c;
  if (a === 0 || b >= 0 || discriminant < 0) return Infinity;
  const t = c / (-b + Math.sqrt(discriminant));
  return t <= 1 ? t : Infinity;
}

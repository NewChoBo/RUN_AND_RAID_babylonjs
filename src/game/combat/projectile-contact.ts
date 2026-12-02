export interface ShotDirection {
  dx: number;
  dz: number;
}

export function unitDirection(dx: number, dz: number): ShotDirection | null {
  const length = Math.hypot(dx, dz);
  return Number.isFinite(length) && length > 0.000001 ? { dx: dx / length, dz: dz / length } : null;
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

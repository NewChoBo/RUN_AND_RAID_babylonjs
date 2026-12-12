import type { PawnPosition } from '../../pawn/pawn.ts';

/** A point in the world, with its height in metres. */
export interface AimedPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface ShotDirection {
  dx: number;
  dz: number;
  /** Vertical metres per horizontal metre for a freely aimed shot. */
  slope?: number;
  /**
   * What the player aimed at. A shot released later, after a wind-up, leaves from where the
   * caster is then and still flies at it.
   */
  at?: AimedPoint;
}

/** Closer than this, a step aside would swing the shot round, so it keeps its bearing. */
const AIM_CONVERGE_METRES = 2;

/**
 * The shot's direction from where it is released at `height`. With an aimed point still ahead,
 * it turns to fly at that point; otherwise it keeps the bearing it was given.
 */
export function aimFromRelease(
  direction: ShotDirection,
  from: Readonly<PawnPosition>,
  height: number | undefined,
): ShotDirection {
  const { at } = direction;
  if (!at) return direction;
  const dx = at.x - from.x;
  const dz = at.z - from.z;
  const horizontal = Math.hypot(dx, dz);
  if (horizontal < AIM_CONVERGE_METRES || dx * direction.dx + dz * direction.dz <= 0)
    return direction;
  return {
    dx: dx / horizontal,
    dz: dz / horizontal,
    ...(direction.slope !== undefined && {
      slope: height === undefined ? direction.slope : (at.y - height) / horizontal,
    }),
    at,
  };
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
  offsetX: number,
  offsetZ: number,
  moveX: number,
  moveZ: number,
  halfWidth: number,
  halfDepth: number,
) {
  // Scale the ellipse to the unit circle.
  const x = offsetX / halfWidth;
  const z = offsetZ / halfDepth;
  const dx = moveX / halfWidth;
  const dz = moveZ / halfDepth;
  const c = x * x + z * z - 1;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  const b = x * dx + z * dz;
  const discriminant = b * b - a * c;
  if (a === 0 || b >= 0 || discriminant < 0) return Infinity;
  const t = c / (-b + Math.sqrt(discriminant));
  return t <= 1 ? t : Infinity;
}

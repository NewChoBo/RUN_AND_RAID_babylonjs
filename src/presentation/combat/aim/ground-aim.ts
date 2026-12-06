import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { SceneViewport, ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';

export type GroundAt = (x: number, z: number) => number;

// Bound grazing rays that never reach the terrain, beyond the field diagonal.
const terrainReach = 256;

function terrainRayDistance(origin: Vec3, direction: Vec3, elevation: number, groundAt: GroundAt) {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!length) return null;
  const x = direction.x / length;
  const y = direction.y / length;
  const z = direction.z / length;
  const clearance = (t: number) =>
    origin.y + t * y - elevation - groundAt(origin.x + t * x, origin.z + t * z);
  if (clearance(0) <= 0) return 0;
  for (let end = 0.25; end <= terrainReach; end += 0.25) {
    if (clearance(end) > 0) continue;
    let front = end - 0.25;
    let back = end;
    for (let i = 0; i < 20; i++) {
      const mid = (front + back) / 2;
      if (clearance(mid) > 0) front = mid;
      else back = mid;
    }
    // The last clear point stays on the near side of a vertical face.
    return front / length;
  }
  return null;
}

export function aimRayDistance(
  origin: Vec3,
  direction: Vec3,
  elevation: number,
  horizonDistance = -1,
  groundAt?: GroundAt,
) {
  if (groundAt)
    return terrainRayDistance(origin, direction, elevation, groundAt) ?? horizonDistance;
  return direction.y < -0.00001 ? (elevation - origin.y) / direction.y : horizonDistance;
}

export function pointOnAimPlane(
  origin: Vec3,
  direction: Vec3,
  elevation: number,
  horizonDistance = -1,
  groundAt?: GroundAt,
): CombatPoint | null {
  const distance = aimRayDistance(origin, direction, elevation, horizonDistance, groundAt);
  return distance < 0
    ? null
    : { x: origin.x + direction.x * distance, z: origin.z + direction.z * distance };
}

export function groundAimInRange(
  origin: Vec3,
  direction: Vec3,
  caster: CombatPoint,
  range: number,
  groundAt?: GroundAt,
) {
  const hit = groundAt && pointOnAimPlane(origin, direction, 0, undefined, groundAt);
  // Preserve the bearing above the horizon, where the forward ray misses the ground.
  const down = hit ? 1 : -direction.y;
  const dx = hit ? hit.x - caster.x : (origin.x - caster.x) * down + origin.y * direction.x;
  const dz = hit ? hit.z - caster.z : (origin.z - caster.z) * down + origin.y * direction.z;
  const length = Math.hypot(dx, dz);
  const inside = down > 0 && length <= range * down;
  if (!length) return { point: { ...caster }, limited: !inside };
  // Leave a margin so rounding cannot move a rim cast outside the simulation's range.
  const scale = inside ? 1 / down : Math.max(0, range - 1e-7) / length;
  return { point: { x: caster.x + dx * scale, z: caster.z + dz * scale }, limited: !inside };
}

/**
 * A point picked on screen, in the simulation's frame. A frame draws the caster `drawn`, a part
 * of a tick away from where the simulation has it, and the camera follows the drawn body; the aim
 * guide is moved by that difference when it is drawn (`aimGuideDraws`). A point found under the
 * cursor is already where the frame draws things, so it is moved back here; otherwise the guide
 * moves it twice and it shakes by up to a tick of the caster's travel.
 */
export function aimFrom(point: CombatPoint, caster: CombatPoint, drawn?: CombatPoint): CombatPoint {
  return drawn ? { x: point.x - drawn.x + caster.x, z: point.z - drawn.z + caster.z } : point;
}

/**
 * A ground point for a placed skill under `cursor`, pulled inside `range` of the caster as it is
 * drawn. The point is in the simulation's frame (`aimFrom`).
 */
export function pickGroundAim(
  viewport: SceneViewport,
  cursor: ScreenPoint,
  caster: CombatPoint,
  range: number,
  drawn?: CombatPoint,
  groundAt?: GroundAt,
) {
  const ray = viewport.rayAt(cursor);
  if (!ray) return;
  const { point, limited } = groundAimInRange(
    ray.origin,
    ray.direction,
    drawn ?? caster,
    range,
    groundAt,
  );
  const aimed = aimFrom(point, caster, drawn);
  return limited
    ? {
        point: aimed,
        limitedCursor: viewport.projectToScreen({ ...point, y: groundAt?.(point.x, point.z) ?? 0 }),
      }
    : { point: aimed };
}

export function groundPointAt(viewport: SceneViewport, cursor: ScreenPoint, groundAt?: GroundAt) {
  const ray = viewport.rayAt(cursor);
  if (!ray || (!groundAt && ray.direction.y >= -0.001)) return;
  return pointOnAimPlane(ray.origin, ray.direction, 0, undefined, groundAt) ?? undefined;
}

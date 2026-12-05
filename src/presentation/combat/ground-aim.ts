import type { CombatPoint } from '#game/combat/combat-state.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { SceneViewport, ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';

export function pointOnAimPlane(
  origin: Vec3,
  direction: Vec3,
  elevation: number,
  horizonDistance = -1,
): CombatPoint | null {
  const distance = direction.y < -0.00001 ? (elevation - origin.y) / direction.y : horizonDistance;
  return distance < 0
    ? null
    : { x: origin.x + direction.x * distance, z: origin.z + direction.z * distance };
}

export function groundAimInRange(
  origin: Vec3,
  direction: Vec3,
  caster: CombatPoint,
  range: number,
) {
  // Preserve the bearing above the horizon, where the forward ray misses the ground.
  const down = -direction.y;
  const dx = (origin.x - caster.x) * down + origin.y * direction.x;
  const dz = (origin.z - caster.z) * down + origin.y * direction.z;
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
) {
  const ray = viewport.rayAt(cursor);
  if (!ray) return;
  const { point, limited } = groundAimInRange(ray.origin, ray.direction, drawn ?? caster, range);
  const aimed = aimFrom(point, caster, drawn);
  return limited
    ? { point: aimed, limitedCursor: viewport.projectToScreen({ ...point, y: 0 }) }
    : { point: aimed };
}

export function groundPointAt(viewport: SceneViewport, cursor: ScreenPoint) {
  const ray = viewport.rayAt(cursor);
  if (!ray || ray.direction.y >= -0.001) return;
  return pointOnAimPlane(ray.origin, ray.direction, 0) ?? undefined;
}

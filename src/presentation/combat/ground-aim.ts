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

export function pickGroundAim(
  viewport: SceneViewport,
  cursor: ScreenPoint,
  caster: CombatPoint,
  range: number,
) {
  const ray = viewport.rayAt(cursor);
  if (!ray) return;
  const { point, limited } = groundAimInRange(ray.origin, ray.direction, caster, range);
  return limited
    ? { point, limitedCursor: viewport.projectToScreen({ ...point, y: 0 }) }
    : { point };
}

export function groundPointAt(viewport: SceneViewport, cursor: ScreenPoint) {
  const ray = viewport.rayAt(cursor);
  if (!ray || ray.direction.y >= -0.001) return;
  return pointOnAimPlane(ray.origin, ray.direction, 0) ?? undefined;
}

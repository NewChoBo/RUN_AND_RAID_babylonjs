import { Matrix, Ray, Vector3, Viewport, type Camera } from '@babylonjs/core';
import type { CombatPoint } from '#game/combat/combat-state.ts';
import { groundAimInRange } from '../../../../presentation/combat/ground-aim.ts';

/** Map a CSS cursor to the cast disc on the ground, regardless of render resolution. */
export function pickGroundAim(
  camera: Camera,
  bounds: DOMRectReadOnly,
  cursor: Pick<PointerEvent, 'clientX' | 'clientY'>,
  caster: CombatPoint,
  range: number,
) {
  const ray = Ray.CreateNew(
    cursor.clientX - bounds.left,
    cursor.clientY - bounds.top,
    bounds.width,
    bounds.height,
    Matrix.IdentityReadOnly,
    camera.getViewMatrix(),
    camera.getProjectionMatrix(),
  );
  const { point, limited } = groundAimInRange(ray.origin, ray.direction, caster, range);
  if (!limited) return { point };
  const screen = Vector3.Project(
    new Vector3(point.x, 0, point.z),
    Matrix.IdentityReadOnly,
    camera.getTransformationMatrix(),
    new Viewport(bounds.left, bounds.top, bounds.width, bounds.height),
  );
  return { point, limitedCursor: { clientX: screen.x, clientY: screen.y } };
}

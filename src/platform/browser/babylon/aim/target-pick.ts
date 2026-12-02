import { createTargetPicker } from '../../../../presentation/combat/target-pick.ts';
import {
  Matrix,
  Vector3,
  Viewport,
  type AbstractMesh,
  type Ray,
  type Scene,
} from '@babylonjs/core';
import type { CombatTarget } from '#game/combat/combat-state.ts';

export interface AimTargetBody {
  target: CombatTarget;
  meshes: readonly AbstractMesh[];
}

/** Only the ground and the current side's target bodies participate in an exact ray hit. */
export function hitTarget(ray: Ray, ground: AbstractMesh, bodies: readonly AimTargetBody[]) {
  let hit = ray.intersectsMesh(ground);
  let target: CombatTarget | undefined;
  for (const body of bodies) {
    for (const mesh of body.meshes) {
      if (!mesh.isEnabled() || !mesh.isVisible) continue;
      const next = ray.intersectsMesh(mesh);
      if (next.hit && (!hit.hit || next.distance < hit.distance)) {
        hit = next;
        target = body.target;
      }
    }
  }
  const point = hit.pickedPoint;
  return { target, point: point ? { x: point.x, z: point.z } : null };
}

/** Compare the cursor disc to the projected hit volumes in CSS pixels, independent of render scale. */
export function nearestTarget(
  scene: Scene,
  bodies: readonly AimTargetBody[],
  bounds: DOMRectReadOnly,
  cursor: { clientX: number; clientY: number },
  radius: number,
  eligible: (target: CombatTarget) => boolean,
  direct: CombatTarget | undefined,
) {
  const viewport = new Viewport(bounds.x, bounds.y, bounds.width, bounds.height);
  const projected = new Vector3();
  const pick = createTargetPicker(bounds, cursor, radius, direct);
  for (const { target, meshes } of bodies) {
    const valid = eligible(target);
    if (!pick.accepts(valid)) continue;
    for (const mesh of meshes) {
      if (!mesh.isEnabled() || !mesh.isVisible) continue;
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity,
        depth = Infinity;
      for (const corner of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
        Vector3.ProjectToRef(
          corner,
          Matrix.IdentityReadOnly,
          scene.getTransformMatrix(),
          viewport,
          projected,
        );
        if (projected.z < 0 || projected.z > 1) continue;
        left = Math.min(left, projected.x);
        right = Math.max(right, projected.x);
        top = Math.min(top, projected.y);
        bottom = Math.max(bottom, projected.y);
        depth = Math.min(depth, projected.z);
      }
      pick.offer(target, valid, { left, right, top, bottom }, depth);
    }
  }
  return pick.result();
}

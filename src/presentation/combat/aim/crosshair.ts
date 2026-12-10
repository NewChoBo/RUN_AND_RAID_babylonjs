import type { CombatPoint } from '#game/combat/combat-state.ts';
import { shotHeight } from '#game/combat/combat-ground.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { WorldRay } from '@run-and-raid/engine-core/viewport.ts';
import { rayActorBoxDistance, type PickCandidate } from '@run-and-raid/engine-core/runtime/pick.ts';
import { aimRayDistance, type GroundAt } from './ground-aim.ts';
import type { ReticleCaster } from './field-reticle.ts';

/** Trace the camera's centre line, then converge on its hit from the hero's release height. */
export function traceCrosshair(
  ray: WorldRay,
  caster: CombatPoint & Pick<ReticleCaster, 'height'>,
  body: Vec3,
  range: number,
  far: number,
  actors: Iterable<PickCandidate<number>>,
  rayBlocked?: (from: Vec3, to: Vec3) => boolean,
  groundAt?: GroundAt,
) {
  const { origin, direction } = ray;
  const at = (t: number): Vec3 => ({
    x: origin.x + direction.x * t,
    y: origin.y + direction.y * t,
    z: origin.z + direction.z * t,
  });
  const reach = far / Math.hypot(direction.x, direction.y, direction.z);
  let distance = reach;
  if (rayBlocked) {
    if (rayBlocked(origin, at(reach))) {
      let clear = 0;
      for (let i = 0; i < 18; i++) {
        const mid = (clear + distance) / 2;
        if (rayBlocked(origin, at(mid))) distance = mid;
        else clear = mid;
      }
      distance = clear;
    }
  } else {
    const ground = aimRayDistance(origin, direction, 0, reach, groundAt);
    if (ground >= 0) distance = Math.min(ground, reach);
  }
  // The camera sits behind the caster. Bodies between its lens and the hero are outside the attack.
  const planarSquared = direction.x ** 2 + direction.z ** 2;
  const casterPlane =
    planarSquared > 0
      ? ((body.x - origin.x) * direction.x + (body.z - origin.z) * direction.z) / planarSquared
      : 0;
  const start = Math.max(0, casterPlane);
  const forwardRay = { origin: at(start), direction };
  let target: number | undefined;
  for (const actor of actors) {
    const entry = rayActorBoxDistance(forwardRay, actor.position, actor.yaw, actor.box);
    if (entry === undefined) continue;
    const hit = start + entry;
    if (hit >= distance) continue;
    distance = hit;
    target = actor.target;
  }
  const hit = at(distance);
  // The rendered body sets the projection and caster plane. The live body releases the shot.
  const muzzle = { ...caster, y: (caster.height ?? body.y) + shotHeight };
  const dx = hit.x - muzzle.x,
    dz = hit.z - muzzle.z;
  const horizontal = Math.hypot(dx, dz);
  const forward = dx * direction.x + dz * direction.z > 0;
  const facing = forward ? Math.atan2(dx, dz) : Math.atan2(direction.x, direction.z);
  const muzzleBlocked = rayBlocked?.(muzzle, hit) ?? false;
  const slope =
    forward && horizontal > 0.01
      ? (hit.y - muzzle.y) / horizontal
      : direction.y / Math.max(0.001, Math.hypot(direction.x, direction.z));
  const groundX = hit.x - body.x;
  const groundZ = hit.z - body.z;
  const groundDistance = Math.hypot(groundX, groundZ);
  const metres = Math.min(groundDistance, Math.max(0, range - 1e-7));
  const groundFacing =
    groundX * direction.x + groundZ * direction.z > 0
      ? Math.atan2(groundX, groundZ)
      : Math.atan2(direction.x, direction.z);
  const point = {
    x: caster.x + Math.sin(groundFacing) * metres,
    z: caster.z + Math.cos(groundFacing) * metres,
  };
  return {
    point,
    target,
    facing,
    slope,
    muzzleBlocked,
    /** The world point under the crosshair, which a shot released later still flies at. */
    at: hit,
    atFeet: target === undefined && distance < reach && groundDistance < 1.25 && direction.y < -0.5,
  };
}

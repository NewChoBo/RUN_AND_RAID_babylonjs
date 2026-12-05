import type { ActorBox } from '@run-and-raid/engine-core/contract/report.ts';
import { createTargetPicker } from '@run-and-raid/engine-core/runtime/pick.ts';
import {
  projectActorBox,
  visibleProjectedPoint,
  type ViewRect,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type {
  ProjectedPoint,
  ProjectedViewport,
  ScreenPoint,
  WorldRay,
} from '@run-and-raid/engine-core/viewport.ts';
import { heroBodyScale } from '#content/characters/catalogs/hero-scale.ts';
import { WAGON_BODY } from '#game/structures/wagon.ts';
import { RAID_CAMERA } from '#game/raid/movement/raid-sight.ts';
import type { RaidHealthChange, RaidPoint, RaidTarget } from '#game/raid/raid-view.ts';
import { aimFrom, pickGroundAim, pointOnAimPlane } from '../combat/ground-aim.ts';
import { raidHealthAnchor } from './raid-presentation.ts';
import type { RaidSceneLocal } from './raid-scene.ts';

/** The wagon as a cursor picks it: its hull, standing square on the road. */
const wagonBox: ActorBox = {
  foot: 0,
  head: 3.4,
  halfWidth: WAGON_BODY.halfWidth,
  halfDepth: WAGON_BODY.halfDepth,
};
/** How far a damage number starts above everything over a runner's head. */
const numberRise = 0.15 * heroBodyScale;

/** How far along a ray it enters an upright box standing on `position`, if it does. */
function rayBoxDistance({ origin, direction }: WorldRay, position: Vec3, box: ActorBox) {
  let enter = 0;
  let leave = Infinity;
  for (const [from, along, low, high] of [
    [origin.x, direction.x, position.x - box.halfWidth, position.x + box.halfWidth],
    [origin.y, direction.y, position.y + box.foot, position.y + box.head],
    [origin.z, direction.z, position.z - box.halfDepth, position.z + box.halfDepth],
  ] as const) {
    if (Math.abs(along) < 1e-9) {
      if (from < low || from > high) return;
      continue;
    }
    const a = (low - from) / along;
    const b = (high - from) / along;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return;
  }
  return enter;
}

/**
 * Aim and overlay answers for the raid course, from the last presented scene. `viewport` is the
 * stage session's: the shared camera pose, lens and screen rectangle, so every renderer gives
 * the same aim point and target.
 */
export function createRaidAim(viewport: ProjectedViewport, rect: () => ViewRect) {
  let shown: RaidSceneLocal | undefined;
  /** Where the last scene drew a runner. */
  const drawn = (caster: { slot?: number }) =>
    caster.slot === undefined ? undefined : shown?.runners[caster.slot]?.position;
  return {
    /** Answer from this scene until the next one. */
    show(next: RaidSceneLocal) {
      shown = next;
    },
    /**
     * A ground point for a placed skill, pulled inside `range` of the caster. With its slot, the
     * point is measured from where the caster is drawn and given in the simulation's frame.
     */
    placement(
      cursor: ScreenPoint,
      caster: RaidPoint & { readonly slot?: number },
      range: number,
    ): { point: RaidPoint; limitedCursor?: ScreenPoint } {
      const at = { x: caster.x, z: caster.z };
      return (shown && pickGroundAim(viewport, cursor, at, range, drawn(caster))) ?? { point: at };
    },
    /** Where a cursor points for a skill that only takes a direction from `caster`. */
    directionPoint(
      cursor: ScreenPoint,
      caster?: RaidPoint & { readonly slot?: number },
    ): RaidPoint | null {
      const ray = shown && viewport.rayAt(cursor);
      const point = ray && pointOnAimPlane(ray.origin, ray.direction, 1, RAID_CAMERA.far);
      return point && caster ? aimFrom(point, caster, drawn(caster)) : (point ?? null);
    },
    /**
     * The target under the cursor, or the nearest one within `radius` pixels of it. `point` is
     * where the cursor's ray lands: on the body it hits, or on the road.
     */
    pickTarget(
      cursor: ScreenPoint,
      side: 'allies' | 'enemies' | 'either',
      radius: number,
      eligible: (target: RaidTarget) => boolean,
    ): { point: RaidPoint | null; target?: RaidTarget } {
      const ray = shown && viewport.rayAt(cursor);
      if (!shown || !ray) return { point: null };
      let point = pointOnAimPlane(ray.origin, ray.direction, 0);
      const bodies: { target: RaidTarget; position: Vec3; box: ActorBox }[] = [];
      for (const mark of shown.runners) {
        if (!mark?.pickable || (side !== 'either' && (side === 'allies') !== mark.ally)) continue;
        bodies.push({ target: mark.slot, position: mark.position, box: mark.box });
      }
      const { wagon, wagonActive } = shown.frame;
      if (side !== 'allies' && wagonActive)
        bodies.push({ target: 'wagon', position: { x: wagon.x, y: 0, z: wagon.z }, box: wagonBox });
      // Only the road and the bodies of the asked side stop the ray.
      let direct: RaidTarget | undefined;
      let nearest = point
        ? Math.hypot(point.x - ray.origin.x, ray.origin.y, point.z - ray.origin.z)
        : Infinity;
      for (const { target, position, box } of bodies) {
        const distance = rayBoxDistance(ray, position, box);
        if (distance === undefined || distance >= nearest) continue;
        nearest = distance;
        direct = target;
        point = {
          x: ray.origin.x + ray.direction.x * distance,
          z: ray.origin.z + ray.direction.z * distance,
        };
      }
      if (direct !== undefined && eligible(direct)) return { point, target: direct };
      const view = rect();
      const pick = createTargetPicker<RaidTarget>(
        {
          left: view.left,
          top: view.top,
          right: view.left + view.width,
          bottom: view.top + view.height,
        },
        cursor,
        radius,
        direct,
      );
      for (const { target, position, box } of bodies) {
        const allowed = eligible(target);
        if (!pick.accepts(allowed)) continue;
        const projected = projectActorBox(viewport.project, view, position, 0, box);
        pick.offer(target, allowed, projected.bounds, projected.depth);
      }
      const target = pick.result();
      return target === undefined ? { point } : { point, target };
    },
    /** Where a damage number starts, in normalized screen coordinates. */
    projectHealthChange(change: RaidHealthChange): ProjectedPoint | null {
      if (!shown) return null;
      const { barHeight, frame } = shown;
      const anchor = raidHealthAnchor(change, frame.view, (slot) => barHeight(slot) + numberRise);
      return anchor && visibleProjectedPoint(viewport.project(anchor));
    },
  };
}

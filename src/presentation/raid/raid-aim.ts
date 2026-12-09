import type { ActorBox } from '@run-and-raid/engine-core/contract/report.ts';
import { pickActor, type PickCandidate } from '@run-and-raid/engine-core/runtime/pick.ts';
import {
  visibleProjectedPoint,
  type ViewRect,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import type {
  ProjectedPoint,
  ProjectedViewport,
  ScreenPoint,
} from '@run-and-raid/engine-core/viewport.ts';
import { heroBodyScale } from '#content/characters/catalogs/hero-scale.ts';
import { WAGON_BODY } from '#game/structures/wagon.ts';
import { RAID_CAMERA } from '#game/raid/movement/raid-sight.ts';
import type { RaidHealthChange, RaidPoint, RaidTarget } from '#game/raid/raid-view.ts';
import { aimFrom, pickGroundAim, pointOnAimPlane } from '../combat/aim/ground-aim.ts';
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

/**
 * Aim and overlay answers for the raid course, from the last presented scene. `viewport` is the
 * stage session's: the shared camera pose, lens and screen rectangle, so every renderer gives
 * the same aim point and target.
 */
export function createRaidAim(viewport: ProjectedViewport, rect: () => ViewRect) {
  let shown: RaidSceneLocal | undefined;
  /** Where the last scene drew a runner. */
  const drawn = (caster: { slot?: number }) =>
    caster.slot === undefined ? undefined : shown?.combatants[caster.slot]?.position;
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
      const ground = pointOnAimPlane(ray.origin, ray.direction, 0);
      // Bodies stand square to the road for picking.
      const bodies: PickCandidate<RaidTarget>[] = [];
      for (const mark of shown.combatants) {
        if (!mark?.pickable || (side !== 'either' && (side === 'allies') !== mark.ally)) continue;
        bodies.push({ target: mark.slot, position: mark.position, yaw: 0, box: mark.box });
      }
      const { wagon, wagonActive } = shown.frame;
      if (side !== 'allies' && wagonActive)
        bodies.push({
          target: 'wagon',
          position: { x: wagon.x, y: 0, z: wagon.z },
          yaw: 0,
          box: wagonBox,
        });
      // Only the road and the bodies of the asked side stop the ray.
      const reach = ground
        ? Math.hypot(ground.x - ray.origin.x, ray.origin.y, ground.z - ray.origin.z)
        : Infinity;
      const { target, along } = pickActor(
        viewport,
        rect(),
        cursor,
        radius,
        bodies,
        eligible,
        reach,
      );
      const point =
        along === undefined
          ? ground
          : {
              x: ray.origin.x + ray.direction.x * along,
              z: ray.origin.z + ray.direction.z * along,
            };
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

import { RAID_RUN_LIMIT_X } from '#game/raid/raid-rules.ts';
import type { ActorBox } from '@run-and-raid/engine-core/contract/report.ts';
import { pickActor, type PickCandidate } from '@run-and-raid/engine-core/runtime/pick.ts';
import {
  perspectiveViewport,
  visibleProjectedPoint,
  type ViewRect,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import type { ProjectedPoint, ScreenPoint } from '@run-and-raid/engine-core/viewport.ts';
import { heroBodyScale } from '#content/characters/catalogs/hero-scale.ts';
import { WAGON_BODY } from '#game/structures/wagon.ts';
import { RAID_CAMERA } from '#game/raid/movement/raid-sight.ts';
import { raidLeapLanding } from '#game/raid/movement/runner-motion.ts';
import type {
  CombatAim,
  HealthChange,
  CombatPoint,
  CombatTarget,
} from '#game/combat/combat-state.ts';
import { aimGuideDraws } from '../combat/aim/aim-guide.ts';
import { aimFrom, pickGroundAim, pointOnAimPlane } from '../combat/aim/ground-aim.ts';
import { raidHealthAnchor, type RaidFrameSample } from './raid-presentation.ts';
import type { RaidRunnerMark, RaidSceneLocal } from './raid-scene.ts';

/** The wagon as a cursor picks it: its hull, standing square on the road. */
const wagonBox: ActorBox = {
  foot: 0,
  head: 3.4,
  halfWidth: WAGON_BODY.halfWidth,
  halfDepth: WAGON_BODY.halfDepth,
};
/** How far a damage number starts above everything over a runner's head. */
const numberRise = 0.15 * heroBodyScale;

type RaidAimMark = Pick<RaidRunnerMark, 'slot' | 'position' | 'box' | 'ally' | 'pickable'>;

/** Aim reads the scene on screen, or the scene being drawn during a frame's aim refresh. */
export function createRaidAim(rect: () => ViewRect) {
  let shown: RaidSceneLocal | undefined;
  let currentSample:
    | {
        frame: RaidFrameSample;
        targets: () => readonly (RaidAimMark | undefined)[];
      }
    | undefined;
  const frame = () => currentSample?.frame ?? shown?.frame;
  const viewport = perspectiveViewport(() => frame()!.camera, RAID_CAMERA, rect);
  const drawn = (caster: { slot?: number }) =>
    caster.slot === undefined ? undefined : frame()?.positions[caster.slot];
  return {
    /** Answer from this scene until the next one. */
    show(next: RaidSceneLocal) {
      shown = next;
    },
    /** Resolve the live preview before this frame presents its camera and actors. */
    sample(
      next: RaidFrameSample,
      targets: () => readonly (RaidAimMark | undefined)[],
      refresh: () => void,
    ) {
      currentSample = { frame: next, targets };
      try {
        refresh();
      } finally {
        currentSample = undefined;
      }
    },
    /**
     * A ground point for a placed skill, pulled inside `range` of the caster. With its slot, the
     * point is measured from where the caster is drawn and given in the simulation's frame.
     */
    placement(
      cursor: ScreenPoint,
      caster: CombatPoint & { readonly slot?: number },
      range: number,
    ): { point: CombatPoint; limitedCursor?: ScreenPoint } {
      const at = { x: caster.x, z: caster.z };
      return (
        (frame() && pickGroundAim(viewport, cursor, at, range, drawn(caster))) ?? { point: at }
      );
    },
    /** Where a cursor points for a skill that only takes a direction from `caster`. */
    directionPoint(
      cursor: ScreenPoint,
      caster?: CombatPoint & { readonly slot?: number },
    ): CombatPoint | null {
      const ray = frame() && viewport.rayAt(cursor);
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
      eligible: (target: CombatTarget) => boolean,
    ): { point: CombatPoint | null; target?: CombatTarget } {
      const current = frame();
      const ray = current && viewport.rayAt(cursor);
      if (!current || !ray) return { point: null };
      const ground = pointOnAimPlane(ray.origin, ray.direction, 0);
      // Bodies stand square to the road for picking.
      const bodies: PickCandidate<CombatTarget>[] = [];
      for (const mark of currentSample?.targets() ?? shown!.combatants) {
        if (!mark?.pickable || (side !== 'either' && (side === 'allies') !== mark.ally)) continue;
        bodies.push({ target: mark.slot, position: mark.position, yaw: 0, box: mark.box });
      }
      const { wagon, wagonActive } = current;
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
    projectHealthChange(change: HealthChange): ProjectedPoint | null {
      if (!shown) return null;
      const { barHeight, frame } = shown;
      const anchor = raidHealthAnchor(change, frame.view, (slot) => barHeight(slot) + numberRise);
      return anchor && visibleProjectedPoint(viewport.project(anchor));
    },
  };
}

/** Reapply the road boundary to a leap after placing its guide in the drawn frame. */
export function raidAimGuideDraws(
  aim: CombatAim,
  { view, positions }: Pick<RaidFrameSample, 'view' | 'positions'>,
) {
  const caster = view.combatants.find(({ x, z }) => x === aim.origin.x && z === aim.origin.z);
  const drawn = caster && positions[caster.slot];
  const target = typeof aim.target === 'number' ? positions[aim.target] : undefined;
  if (caster && drawn && aim.kind === 'leap' && aim.landingImpact && aim.point) {
    const point = {
      x: aim.point.x + drawn.x - aim.origin.x,
      z: aim.point.z + drawn.z - aim.origin.z,
    };
    return aimGuideDraws({
      ...aim,
      origin: drawn,
      point,
      landingImpact: raidLeapLanding(point, RAID_RUN_LIMIT_X, caster.tickRate),
    });
  }
  return aimGuideDraws(aim, drawn, target);
}

import type {
  ProjectedPoint,
  ProjectedViewport,
  ScreenPoint,
} from '@run-and-raid/engine-core/viewport.ts';
import { traceCrosshair } from '../combat/aim/crosshair.ts';
import type { ReticleCaster } from '../combat/aim/field-reticle.ts';
import { slimeHeadHeight } from '#content/monsters/slime.ts';
import {
  survivalDamageNumberRise,
  survivalPracticeTarget,
} from '#content/survivors/field-assets.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import {
  visibleProjectedPoint,
  type ViewRect,
} from '@run-and-raid/engine-core/runtime/viewport.ts';
import { aimFrom, aimRayDistance, groundPointAt, pickGroundAim } from '../combat/aim/ground-aim.ts';
import { pickActor, type PickCandidate } from '@run-and-raid/engine-core/runtime/pick.ts';
import { survivalCameraLens } from './survival-camera.ts';
import type { SurvivalFrame, SurvivalModels } from './survival-frame.ts';

/** A caster as the simulation has it, with its combat slot to find where it is drawn. */
export type SurvivalCaster = SurvivalPosition & { readonly slot?: number };

/**
 * Aim and overlay answers for the survival field, from the last presented scene. `viewport` is
 * the stage session's: the shared camera pose, lens and screen rectangle, so every renderer
 * gives the same aim point and target.
 */
export function createSurvivalAim(
  viewport: ProjectedViewport,
  rect: () => ViewRect,
  boxes: SurvivalModels['boxes'],
  monsters: SurvivalModels['monsters'] = {},
) {
  let frame: SurvivalFrame | undefined;
  // An actor without a facing this frame keeps the one it last had.
  const yaws: number[] = [];
  const box = { hero: boxes.hero, slime: boxes.slime, target: survivalPracticeTarget.box };

  function* candidates(eligible?: (slot: number) => boolean): Generator<PickCandidate<number>> {
    for (const { slot, kind, model, visible, position } of frame?.actors ?? []) {
      const shape = kind === 'monster' ? model && monsters[model]?.box : box[kind];
      if (visible && shape && (!eligible || eligible(slot)))
        yield { target: slot, position, yaw: yaws[slot] ?? 0, box: shape };
    }
  }

  /** The combatant a cursor picks: the body its ray enters before the ground, else the nearest. */
  function pickActorAt(cursor: ScreenPoint, radius: number, eligible: (slot: number) => boolean) {
    const ray = viewport.rayAt(cursor);
    const distance =
      ray && aimRayDistance(ray.origin, ray.direction, 0, undefined, frame?.groundAt);
    const reach = distance !== undefined && distance >= 0 ? distance : Infinity;
    return pickActor(viewport, rect(), cursor, radius, [...candidates()], eligible, reach).target;
  }

  /** Where the last frame drew a combatant. */
  const drawn = ({ slot }: SurvivalCaster) =>
    slot === undefined ? undefined : frame?.actors[slot]?.position;

  return {
    /** Answer from this frame until the next one. */
    show(next: SurvivalFrame) {
      frame = next;
      for (const { slot, yaw } of next.actors) if (yaw !== undefined) yaws[slot] = yaw;
    },
    /** Trace the screen centre to the first visible body or terrain, excluding the caster. */
    crosshair(caster: ReticleCaster, range: number) {
      if (!frame) return;
      const bounds = rect();
      const ray = viewport.rayAt({
        clientX: bounds.left + bounds.width / 2,
        clientY: bounds.top + bounds.height / 2,
      });
      const body = drawn(caster);
      if (!ray || !body) return;
      return traceCrosshair(
        ray,
        caster,
        body,
        range,
        survivalCameraLens.far,
        candidates((slot) => slot !== caster.slot && frame?.actors[slot]?.vitals?.hp !== 0),
        frame.rayBlocked,
        frame.groundAt,
      );
    },
    /**
     * The ground under a cursor. With the caster and its slot, it is given in the simulation's
     * frame, as `placement` gives it.
     */
    aimAt(cursor: ScreenPoint, caster?: SurvivalCaster): SurvivalPosition | undefined {
      const point = frame && groundPointAt(viewport, cursor, frame.groundAt);
      return point && caster ? aimFrom(point, caster, drawn(caster)) : point;
    },
    /**
     * A ground point for a placed skill, pulled inside `range` of the caster. With its slot, the
     * point is measured from where the caster is drawn and given in the simulation's frame.
     */
    placement: (cursor: ScreenPoint, caster: SurvivalCaster, range: number) =>
      frame && pickGroundAim(viewport, cursor, caster, range, drawn(caster), frame.groundAt),
    pickTarget: (cursor: ScreenPoint, radius: number, eligible: (slot: number) => boolean) =>
      frame && pickActorAt(cursor, radius, eligible),
    /**
     * The ground the player's side sees, as an ellipse in normalized screen coordinates: its
     * centre and half extents. Null without a fog. The circle on the ground is sampled all
     * round, so the tilted and turned camera still gets the box it really covers.
     */
    fogOnScreen(): { x: number; y: number; rx: number; ry: number } | null {
      const fog = frame?.fog;
      if (!fog) return null;
      const { center, radius } = fog;
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity;
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * 2 * Math.PI;
        const point = viewport.project({
          x: center.x + Math.sin(angle) * radius,
          y: center.y,
          z: center.z + Math.cos(angle) * radius,
        });
        left = Math.min(left, point.x);
        right = Math.max(right, point.x);
        top = Math.min(top, point.y);
        bottom = Math.max(bottom, point.y);
      }
      return {
        x: (left + right) / 2,
        y: (top + bottom) / 2,
        rx: (right - left) / 2,
        ry: (bottom - top) / 2,
      };
    },
    /** Where a damage number starts, in normalized screen coordinates. */
    projectHealthChange(change: HealthChange): ProjectedPoint | null {
      if (!frame) return null;
      // A hit on ground the player's side does not see shows no number.
      if (frame.sees && !frame.sees(change.x, change.z)) return null;
      const actor = typeof change.target === 'number' ? frame.actors[change.target] : undefined;
      const height = (actor?.barHeight ?? slimeHeadHeight) + survivalDamageNumberRise;
      return visibleProjectedPoint(
        viewport.project({ x: change.x, y: change.elevation + height, z: change.z }),
      );
    },
  };
}

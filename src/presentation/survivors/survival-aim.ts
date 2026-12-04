import type { ProjectedPoint, ScreenPoint } from '#engine-interface/viewport.ts';
import {
  slimeHeadHeight,
  survivalDamageNumberRise,
  survivalPracticeTarget,
} from '#content/survivors/field-assets.ts';
import type { HealthChange } from '#game/combat/combat-state.ts';
import type { SurvivalPosition } from '#game/survivors/field-movement.ts';
import {
  perspectiveViewport,
  visibleProjectedPoint,
  type ViewRect,
} from '#engine-interface/runtime/viewport.ts';
import { groundPointAt, pickGroundAim } from '../combat/ground-aim.ts';
import { pickActorBox, type PickCandidate } from '#engine-interface/runtime/pick.ts';
import { survivalCameraLens } from './survival-camera.ts';
import type { SurvivalFrame, SurvivalModels } from './survival-frame.ts';

/**
 * Aim and overlay answers for the survival field, from the last presented frame. The camera pose,
 * lens and screen rectangle are shared, so every renderer gives the same aim point and target.
 */
export function createSurvivalAim(rect: () => ViewRect, boxes: SurvivalModels['boxes']) {
  let frame: SurvivalFrame | undefined;
  // An actor without a facing this frame keeps the one it last had.
  const yaws: number[] = [];
  const viewport = perspectiveViewport(() => frame!.camera, survivalCameraLens, rect);
  const box = { hero: boxes.hero, slime: boxes.slime, target: survivalPracticeTarget.box };

  function* candidates(): Generator<PickCandidate<number>> {
    for (const { slot, kind, visible, position } of frame?.actors ?? []) {
      const shape = box[kind];
      if (visible && shape) yield { target: slot, position, yaw: yaws[slot] ?? 0, box: shape };
    }
  }

  return {
    /** Answer from this frame until the next one. */
    show(next: SurvivalFrame) {
      frame = next;
      for (const { slot, yaw } of next.actors) if (yaw !== undefined) yaws[slot] = yaw;
    },
    aimAt: (cursor: ScreenPoint): SurvivalPosition | undefined =>
      frame && groundPointAt(viewport, cursor),
    /** A ground point for a placed skill, pulled inside `range` of the caster. */
    placement: (cursor: ScreenPoint, caster: SurvivalPosition, range: number) =>
      frame && pickGroundAim(viewport, cursor, caster, range),
    pickTarget: (cursor: ScreenPoint, radius: number, eligible: (slot: number) => boolean) =>
      frame && pickActorBox(viewport.project, rect(), cursor, radius, candidates(), eligible),
    /** Where a damage number starts, in normalized screen coordinates. */
    projectHealthChange(change: HealthChange): ProjectedPoint | null {
      if (!frame) return null;
      const actor = typeof change.target === 'number' ? frame.actors[change.target] : undefined;
      const height = (actor?.barHeight ?? slimeHeadHeight) + survivalDamageNumberRise;
      return visibleProjectedPoint(
        viewport.project({ x: change.x, y: change.elevation + height, z: change.z }),
      );
    },
  };
}

export type SurvivalAim = ReturnType<typeof createSurvivalAim>;

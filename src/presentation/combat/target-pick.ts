import type { Vec3 } from '#engine-interface/vec3.ts';
import type { ProjectedPoint, ScreenPoint } from '#engine-interface/viewport.ts';
import { projectActorBox, type ActorBox, type ViewRect } from '../camera/perspective-viewport.ts';

interface ScreenBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function createTargetPicker<T>(
  bounds: ScreenBounds,
  cursor: { clientX: number; clientY: number },
  radius: number,
  direct?: T,
) {
  let nearest: T | undefined;
  let best = radius * radius;
  let nearestDepth = Infinity;
  let foundEligible = false;
  return {
    accepts(eligible: boolean) {
      return eligible || (!foundEligible && direct === undefined);
    },
    offer(target: T, eligible: boolean, { left, right, top, bottom }: ScreenBounds, depth: number) {
      if (right < bounds.left || left > bounds.right || bottom < bounds.top || top > bounds.bottom)
        return;
      const dx = Math.max(0, left - cursor.clientX, cursor.clientX - right);
      const dy = Math.max(0, top - cursor.clientY, cursor.clientY - bottom);
      const distance = dx * dx + dy * dy;
      if (distance > radius * radius) return;
      if (
        (eligible && !foundEligible) ||
        distance < best ||
        (distance === best && depth < nearestDepth)
      ) {
        foundEligible = eligible;
        nearest = target;
        best = distance;
        nearestDepth = depth;
      }
    },
    result: (directHit = direct) => (foundEligible ? nearest : (directHit ?? nearest)),
  };
}

export interface PickCandidate<T> {
  readonly target: T;
  readonly position: Vec3;
  readonly yaw: number;
  readonly box: ActorBox;
}

/**
 * Pick the actor whose projected box is nearest the cursor, within `radius` pixels. Every
 * renderer answers with this one rule; the candidates are the actors it currently shows.
 */
export function pickActorBox<T>(
  project: (point: Vec3) => ProjectedPoint,
  rect: ViewRect,
  cursor: ScreenPoint,
  radius: number,
  candidates: Iterable<PickCandidate<T>>,
  eligible: (target: T) => boolean,
) {
  const bounds = {
    left: rect.left,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
  };
  const pick = createTargetPicker<T>(bounds, cursor, radius);
  for (const { target, position, yaw, box } of candidates) {
    const allowed = eligible(target);
    if (!pick.accepts(allowed)) continue;
    const projected = projectActorBox(project, rect, position, yaw, box);
    pick.offer(target, allowed, projected.bounds, projected.depth);
  }
  return pick.result();
}

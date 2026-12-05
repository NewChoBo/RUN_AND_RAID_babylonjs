import type { ActorBox } from '../contract/report.ts';
import type { Vec3 } from '../vec3.ts';
import type { ProjectedPoint, ProjectedViewport, ScreenPoint, WorldRay } from '../viewport.ts';
import { projectActorBox, type ViewRect } from './viewport.ts';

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

/**
 * How far along `ray` it enters the box of an actor standing on `position` and turned by `yaw`,
 * or undefined when it misses. The ray's direction need not be of unit length; the distance is
 * in its units.
 */
export function rayActorBoxDistance(
  { origin, direction }: WorldRay,
  position: Vec3,
  yaw: number,
  box: ActorBox,
) {
  // Into the box's own frame, where it stands square on its feet.
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const local = (x: number, z: number) => ({ x: x * cos - z * sin, z: x * sin + z * cos });
  const from = local(origin.x - position.x, origin.z - position.z);
  const along = local(direction.x, direction.z);
  let enter = 0;
  let leave = Infinity;
  for (const [start, step, low, high] of [
    [from.x, along.x, -box.halfWidth, box.halfWidth],
    [origin.y - position.y, direction.y, box.foot, box.head],
    [from.z, along.z, -box.halfDepth, box.halfDepth],
  ] as const) {
    if (Math.abs(step) < 1e-9) {
      if (start < low || start > high) return;
      continue;
    }
    const a = (low - start) / step;
    const b = (high - start) / step;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return;
  }
  return enter;
}

/**
 * The actor a cursor picks. First the body its ray enters before it reaches `groundDistance`
 * (along the same ray); if that body may be picked it is the answer. Otherwise the eligible actor
 * whose projected box is nearest the cursor within `radius` pixels, and failing that the body the
 * ray entered. `along` is where the ray entered the nearest body, picked or not, so a caller can
 * aim at it. Every mode answers with this one rule.
 */
export function pickActor<T>(
  viewport: Pick<ProjectedViewport, 'project' | 'rayAt'>,
  rect: ViewRect,
  cursor: ScreenPoint,
  radius: number,
  candidates: readonly PickCandidate<T>[],
  eligible: (target: T) => boolean,
  groundDistance = Infinity,
): { target?: T; along?: number } {
  const ray = viewport.rayAt(cursor);
  let direct: T | undefined;
  let along: number | undefined;
  if (ray)
    for (const { target, position, yaw, box } of candidates) {
      const distance = rayActorBoxDistance(ray, position, yaw, box);
      if (distance === undefined || distance >= (along ?? groundDistance)) continue;
      along = distance;
      direct = target;
    }
  const at = along === undefined ? {} : { along };
  if (direct !== undefined && eligible(direct)) return { target: direct, ...at };
  const bounds = {
    left: rect.left,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
  };
  const pick = createTargetPicker<T>(bounds, cursor, radius, direct);
  for (const { target, position, yaw, box } of candidates) {
    const allowed = eligible(target);
    if (!pick.accepts(allowed)) continue;
    const projected = projectActorBox(viewport.project, rect, position, yaw, box);
    pick.offer(target, allowed, projected.bounds, projected.depth);
  }
  const target = pick.result();
  return target === undefined ? at : { target, ...at };
}

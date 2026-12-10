import { clamp } from '../../shared/math.ts';
import type { CombatPoint } from '../combat/combat-state.ts';
import type { Hittable, Targetable } from '../combat/combat-target.ts';
import { standardContact } from '#content/combat/contact-profile.ts';

/**
 * The wagon's footprint in horizontal metres; the rear and front wheels extend beyond the bed.
 * `height` is how high it stands from the ground with the rider on its bed.
 */
export const WAGON_BODY = { halfWidth: 1.8, halfDepth: 1.92, height: 3.2 } as const;

// Intersect a swept interval with a stationary slab on one separating axis.
function overlap(
  times: { enter: number; exit: number },
  start: number,
  delta: number,
  half: number,
) {
  if (delta === 0) return Math.abs(start) <= half;
  const a = (-half - start) / delta;
  const b = (half - start) / delta;
  times.enter = Math.max(times.enter, Math.min(a, b));
  times.exit = Math.min(times.exit, Math.max(a, b));
  return times.enter <= times.exit;
}

/**
 * A wagon as something attacks can reach: where they touch its hull and where they aim. The
 * mode says where the wagon is at each tick with `centerAt`, and what a hit on it means.
 */
export function wagonHull(centerAt: (tick: number) => CombatPoint) {
  function contact(from: CombatPoint, tick: number): CombatPoint {
    const center = centerAt(tick);
    return {
      x: clamp(from.x, center.x - WAGON_BODY.halfWidth, center.x + WAGON_BODY.halfWidth),
      z: clamp(from.z, center.z - WAGON_BODY.halfDepth, center.z + WAGON_BODY.halfDepth),
    };
  }

  /** Nearest point on the hull inside a sector that faces +Z (half-angle up to 90 degrees). */
  function sectorContact(from: CombatPoint, tick: number, halfAngle: number): CombatPoint | null {
    const point = contact(from, tick);
    const lateral = Math.abs(point.x - from.x);
    const dz = lateral === 0 ? 0 : lateral / Math.tan(halfAngle);
    const z = Math.max(point.z, from.z + dz);
    const front = centerAt(tick).z + WAGON_BODY.halfDepth;
    return z <= front + 1e-9 ? { x: point.x, z: Math.min(z, front) } : null;
  }

  /** First contact with the body during a segment. Padding is a radius with rounded corners. */
  function segmentContact(
    from: CombatPoint,
    to: CombatPoint,
    tick: number,
    padding = 0,
    previousTick = tick,
  ): number | null {
    const start = centerAt(previousTick);
    const end = centerAt(tick);
    const x = from.x - start.x,
      z = from.z - start.z;
    const dx = to.x - end.x - x,
      dz = to.z - from.z - (end.z - start.z);
    const { halfWidth, halfDepth } = WAGON_BODY;
    const times = { enter: 0, exit: 1 };
    if (!overlap(times, x, dx, halfWidth + padding) || !overlap(times, z, dz, halfDepth + padding))
      return null;
    if (!padding) return times.enter;
    const ex = x + dx * times.enter,
      ez = z + dz * times.enter;
    const cx = clamp(ex, -halfWidth, halfWidth),
      cz = clamp(ez, -halfDepth, halfDepth);
    if (Math.hypot(ex - cx, ez - cz) <= padding) return times.enter;
    // The expanded box was entered through a corner. Intersect its circular cap.
    const ox = x - cx,
      oz = z - cz;
    const a = dx * dx + dz * dz,
      b = ox * dx + oz * dz;
    const c = ox * ox + oz * oz - padding * padding;
    const discriminant = b * b - a * c;
    if (a === 0 || b >= 0 || discriminant < 0) return null;
    const t = c / (-b + Math.sqrt(discriminant));
    return t >= 0 && t <= times.exit ? t : null;
  }

  /** Sweep the projectile's transverse edge against the translating body over one tick. */
  function projectileContact(
    from: CombatPoint,
    to: CombatPoint,
    tick: number,
    dx: number,
    dz: number,
    halfWidth: number,
  ): number | null {
    if (!halfWidth) return segmentContact(from, to, tick, 0, tick - 1);
    const start = centerAt(tick - 1);
    const end = centerAt(tick);
    const x = from.x - start.x,
      z = from.z - start.z;
    const vx = to.x - end.x - x,
      vz = to.z - from.z - (end.z - start.z);
    const times = { enter: 0, exit: 1 };
    // The rectangle contributes two axis normals and the transverse edge contributes the heading.
    if (
      !overlap(times, x, vx, WAGON_BODY.halfWidth + halfWidth * Math.abs(dz)) ||
      !overlap(times, z, vz, WAGON_BODY.halfDepth + halfWidth * Math.abs(dx)) ||
      !overlap(
        times,
        x * dx + z * dz,
        vx * dx + vz * dz,
        WAGON_BODY.halfWidth * Math.abs(dx) + WAGON_BODY.halfDepth * Math.abs(dz),
      )
    )
      return null;
    return times.enter;
  }

  const target = {
    id: 'wagon',
    aimPoint: contact,
    aimHeight: (_tick) => 1.8,
    projectileContact({ from, to, tick, direction, profile }) {
      return projectileContact(
        from,
        to,
        tick,
        direction.dx,
        direction.dz,
        Math.max(0, profile.halfWidth - standardContact.halfWidth),
      );
    },
    splashPoint: (from, tick, fraction) => contact(from, tick - 1 + fraction),
    sectorContact,
    segmentContact,
  } satisfies Targetable<'wagon'> &
    Hittable<'wagon'> & {
      sectorContact: typeof sectorContact;
      segmentContact: typeof segmentContact;
    };

  return { contact, sectorContact, segmentContact, projectileContact, target };
}

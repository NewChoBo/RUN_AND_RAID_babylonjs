import { combatLeapHeight } from '#game/combat/combatant-height.ts';
import type { CombatAim, CombatPoint } from '#game/combat/combat-state.ts';
import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { GroundAt } from './ground-aim.ts';

const leapSegments = 24;
// Local +Z spans the cast distance. Height stays in metres at every range.
export const aimPolylines = [
  {
    id: 'leap',
    name: 'leap trajectory',
    color: '#62f5cf',
    points: Array.from({ length: leapSegments + 1 }, (_, index) => {
      const z = index / leapSegments;
      return { x: 0, y: combatLeapHeight(z), z };
    }),
  },
] as const;

export const aimSectorSegments = 32;
export function sampleAimSector<T>(angles: readonly number[], pointAt: (angle: number) => T): T[] {
  const start = Math.min(...angles);
  const end = Math.max(...angles);
  return Array.from({ length: aimSectorSegments + 1 }, (_, index) =>
    pointAt(start + ((end - start) * index) / aimSectorSegments),
  );
}

export function aimGuideStyle(aim: CombatAim) {
  const { kind, status, point, range, radius, origin } = aim;
  const end = aim.dash?.end ?? aim.blinkEnd;
  const landing = kind === 'leap' && status === 'ready' ? (aim.landingImpact ?? aim.landing) : null;
  const footprint =
    point &&
    (kind === 'leap' ||
      kind === 'field' ||
      kind === 'pulse' ||
      (status === 'ready' && (kind === 'ward' || kind === 'target')))
      ? { point: aim.landingImpact ?? point, radius: radius || 0.8 }
      : null;
  return {
    color:
      kind === 'direction'
        ? '#82e6ed'
        : status !== 'ready'
          ? '#ff727b'
          : aim.count === 0 && !aim.allies
            ? '#ffe099'
            : '#62f5cf',
    extent:
      kind !== 'pulse' && aim.flight?.guide !== 'sector' ? { point: origin, radius: range } : null,
    footprint,
    field: kind === 'field' && point && radius > 0 ? { point, radius } : null,
    lines: landing
      ? [
          {
            id: 'leap' as const,
            position: { x: origin.x, y: 0.12, z: origin.z },
            yaw: Math.atan2(landing.x - origin.x, landing.z - origin.z),
            length: Math.hypot(landing.x - origin.x, landing.z - origin.z),
          },
        ]
      : [],
    arrival: kind === 'target' && status === 'ready' ? end : null,
  };
}

const straight = [0];
export function aimFlight(aim: CombatAim) {
  const target = aim.kind === 'target' && aim.status === 'ready' && (aim.dash?.end || aim.flight);
  const point = aim.dash?.end ?? aim.point;
  if (!point || (aim.kind !== 'direction' && !target)) return;
  const x = point.x - aim.origin.x;
  const z = point.z - aim.origin.z;
  const distance = Math.hypot(x, z);
  if (distance < 0.000001) return;
  return {
    distance: aim.dash ? distance : aim.range,
    yaw: Math.atan2(x, z),
    angles: aim.flight?.angles ?? straight,
    sector: aim.flight?.guide === 'sector',
  };
}

/** The key of the custom draw for one filled flight lane. Its fallback is an arrow polyline. */
export const AIM_LANE = 'aim.lane';

/** Parameters of an `AIM_LANE` draw. `halfWidth` is zero when the skill has no travel width. */
export interface AimLaneParams {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly length: number;
  readonly halfWidth: number;
  readonly color: string;
}

const extentInk = { color: '#b9dafa', opacity: 1 };
// A ring is this much of its radius thick, and its parts sit at these heights over the ground.
const ringThickness = 0.065;
const heights = { extent: 0.09, footprint: 0.12, field: 0.085, arrival: 0.12, flight: 0.15 };
const arrivalRadius = 0.42;

/** Move a guide draw across the ground. */
function shifted(draw: Draw, dx: number, dz: number, groundAt?: GroundAt): Draw {
  const move = <P extends Vec3>(point: P): P => {
    const x = point.x + dx;
    const z = point.z + dz;
    return { ...point, x, y: point.y + (groundAt?.(x, z) ?? 0), z };
  };
  switch (draw.kind) {
    case 'polyline':
      return { ...draw, points: draw.points.map(move) };
    case 'custom':
      return {
        ...draw,
        params: move(draw.params as unknown as AimLaneParams) as unknown as typeof draw.params,
        fallback: draw.fallback.map((part) => shifted(part, dx, dz, groundAt)),
      };
    case 'ring':
    case 'disc':
    case 'sector':
      return { ...draw, center: move(draw.center) };
    default:
      return draw;
  }
}

/** Whether the ring on the aim's point stands on a runner it names, and moves with that runner. */
const onRunner = (aim: CombatAim) =>
  typeof aim.target === 'number' && (aim.kind === 'target' || aim.kind === 'ward');

/**
 * The guide for an aim. The aim is measured from where the simulation has its caster and target,
 * and a frame draws each of them a part of a tick away from there. `casterOnScreen` and
 * `targetOnScreen` are where this frame draws them: the guide stays on the caster, and the ring
 * on a named target stays on that target, instead of stepping after them once a tick.
 *
 * A point the player picked on screen has to reach the simulation in its frame too: see
 * `aimFrom` in `ground-aim.ts`. Otherwise it is moved here a second time.
 */
export function aimGuideDraws(
  aim: CombatAim,
  casterOnScreen?: { x: number; z: number },
  targetOnScreen?: { x: number; z: number },
  groundAt?: GroundAt,
): Draw[] {
  const onTarget = new Set<Draw>();
  const draws = guideDraws(aim, onTarget);
  const offset = (from: CombatPoint | null, to?: { x: number; z: number }) =>
    from && to ? { dx: to.x - from.x, dz: to.z - from.z } : { dx: 0, dz: 0 };
  const caster = offset(aim.origin, casterOnScreen);
  // Without its own place on screen, the target's ring moves with the rest of the guide.
  const target = targetOnScreen ? offset(aim.point, targetOnScreen) : caster;
  return draws.map((draw) => {
    const { dx, dz } = onTarget.has(draw) ? target : caster;
    return dx || dz || groundAt ? shifted(draw, dx, dz, groundAt) : draw;
  });
}

/** The guide where the simulation has it. Rings on a named target are put in `onTarget`. */
function guideDraws(aim: CombatAim, onTarget: Set<Draw>): Draw[] {
  const style = aimGuideStyle(aim);
  const ink = { color: style.color, opacity: 0.86 };
  const line = { color: style.color, opacity: 1 };
  const draws: Draw[] = [];
  const ring = (point: { x: number; z: number }, y: number, radius: number): Draw => ({
    kind: 'ring',
    center: { x: point.x, y, z: point.z },
    radius,
    thickness: ringThickness * radius,
    ink,
  });
  if (style.extent)
    draws.push({
      kind: 'ring',
      center: { x: style.extent.point.x, y: heights.extent, z: style.extent.point.z },
      radius: style.extent.radius,
      ink: extentInk,
    });
  const onRunnerRing = (draw: Draw) => {
    draws.push(draw);
    if (onRunner(aim)) onTarget.add(draw);
  };
  if (style.footprint)
    onRunnerRing(ring(style.footprint.point, heights.footprint, style.footprint.radius));
  if (style.field)
    draws.push({
      kind: 'disc',
      center: { x: style.field.point.x, y: heights.field, z: style.field.point.z },
      radius: style.field.radius,
      ink: { color: style.color, opacity: 0.18 },
    });
  if (style.arrival) onRunnerRing(ring(style.arrival, heights.arrival, arrivalRadius));
  for (const pose of style.lines) {
    const shape = aimPolylines.find(({ id }) => id === pose.id)!;
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);
    draws.push({
      kind: 'polyline',
      points: shape.points.map(({ x, y, z }) => ({
        x: pose.position.x + x * cos + z * pose.length * sin,
        y: pose.position.y + y,
        z: pose.position.z - x * sin + z * pose.length * cos,
      })),
      closed: false,
      width: 0,
      ink: { color: shape.color, opacity: 1 },
    });
  }
  const flight = aimFlight(aim);
  if (!flight || flight.distance <= 0) return draws;
  const { origin } = aim;
  const y = heights.flight;
  const start = { x: origin.x, y, z: origin.z };
  const pointAt = (angle: number, distance = flight.distance): Vec3 => ({
    x: origin.x + Math.sin(flight.yaw + angle) * distance,
    y,
    z: origin.z + Math.cos(flight.yaw + angle) * distance,
  });
  if (flight.sector) {
    const from = Math.min(...flight.angles);
    const to = Math.max(...flight.angles);
    draws.push(
      {
        kind: 'sector',
        center: start,
        yaw: flight.yaw + (from + to) / 2,
        halfAngle: (to - from) / 2,
        radius: flight.distance,
        ink: { color: style.color, opacity: 0.3 },
      },
      {
        kind: 'polyline',
        points: [start, ...sampleAimSector(flight.angles, (angle) => pointAt(angle)), start],
        closed: false,
        width: 0,
        ink: line,
      },
    );
    return draws;
  }
  for (const angle of flight.angles) {
    const yaw = flight.yaw + angle;
    const full = pointAt(angle);
    const tip = pointAt(angle, flight.distance * 0.86);
    // Barbs to each side of the heading.
    const dx = Math.cos(yaw) * 0.27;
    const dz = -Math.sin(yaw) * 0.27;
    const params: AimLaneParams = {
      ...start,
      yaw,
      length: flight.distance,
      halfWidth: aim.flight?.contact.halfWidth ?? 0,
      color: style.color,
    };
    draws.push({
      kind: 'custom',
      key: AIM_LANE,
      params: { ...params },
      fallback: [
        {
          kind: 'polyline',
          points: [
            start,
            full,
            { x: tip.x - dx, y, z: tip.z - dz },
            full,
            { x: tip.x + dx, y, z: tip.z + dz },
          ],
          closed: false,
          width: 0,
          ink: line,
        },
      ],
    });
  }
  return draws;
}

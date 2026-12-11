import { shotHeight } from '#game/combat/combat-ground.ts';
import { combatLeapHeight } from '#game/combat/combatant-height.ts';
import type { CombatAim, CombatPoint } from '#game/combat/combat-state.ts';
import type { Draw } from '@run-and-raid/engine-core/contract/frame.ts';
import type { Vec3 } from '@run-and-raid/engine-core/vec3.ts';
import type { GroundAt } from './ground-aim.ts';
import { surfaceGuide } from './surface-guide.ts';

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

const aimSectorSegments = 32;
function sampleAimSector<T>(angles: readonly number[], pointAt: (angle: number) => T): T[] {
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
  if (!point || (aim.kind !== 'direction' && !aim.dash && !target)) return;
  const x = point.x - aim.origin.x;
  const z = point.z - aim.origin.z;
  const distance = Math.hypot(x, z);
  if (distance < 0.000001) return;
  return {
    distance: aim.dash
      ? distance
      : aim.flightDistances
        ? Math.max(...aim.flightDistances)
        : aim.range,
    yaw: aim.flightYaw ?? Math.atan2(x, z),
    angles: aim.flight?.angles ?? straight,
    sector: aim.flight?.guide === 'sector',
  };
}

/** One flight lane. `halfWidth` is zero when the skill has no travel width. */
interface AimLaneParams {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly length: number;
  readonly halfWidth: number;
  readonly color: string;
}

/** A flight lane until the guide is placed: it becomes a filled arrow, or a ribbon on a surface. */
interface LaneMark {
  readonly kind: 'lane';
  readonly params: AimLaneParams;
}
type GuideDraw = Draw | LaneMark;

/** The lane arrow: its shaft and head are this wide at every length, and the head starts here. */
const laneArrow = { shaftHalfWidth: 0.22, headHalfWidth: 0.64, headStart: 0.83 } as const;
const laneInk = 0.86;
const laneWash = 0.3;

/**
 * A flight lane as a filled arrow, with the width the shot sweeps washed in under it. Each part is
 * a ribbon whose `offsets` give its half width.
 */
function laneDraws({ x, y, z, yaw, length, halfWidth, color }: AimLaneParams): Draw[] {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const at = (along: number, lift = 0): Vec3 => ({
    x: x + sin * along * length,
    y: y + lift,
    z: z + cos * along * length,
  });
  const side = (half: number): Vec3 => ({ x: cos * half, y: 0, z: -sin * half });
  const draws: Draw[] = [];
  if (halfWidth > 0)
    draws.push({
      kind: 'polyline',
      points: [at(0, -0.01), at(1, -0.01)],
      offsets: [side(halfWidth), side(halfWidth)],
      closed: false,
      width: 0,
      ink: { color, opacity: laneWash },
    });
  draws.push(
    {
      kind: 'polyline',
      points: [at(0), at(laneArrow.headStart)],
      offsets: [side(laneArrow.shaftHalfWidth), side(laneArrow.shaftHalfWidth)],
      closed: false,
      width: 0,
      ink: { color, opacity: laneInk },
    },
    {
      kind: 'polyline',
      points: [at(laneArrow.headStart), at(1)],
      offsets: [side(laneArrow.headHalfWidth), side(laneArrow.headHalfWidth * 1e-3)],
      closed: false,
      width: 0,
      ink: { color, opacity: laneInk },
    },
  );
  return draws;
}

const extentInk = { color: '#b9dafa', opacity: 1 };
// A ring is this much of its radius thick, and its parts sit at these heights over the ground.
const ringThickness = 0.065;
const heights = { extent: 0.09, footprint: 0.12, field: 0.085, arrival: 0.12, flight: 0.15 };
const arrivalRadius = 0.42;
const linkRadius = 0.5;

/** Move a guide draw across the ground. */
function shifted<D extends GuideDraw>(draw: D, dx: number, dz: number, groundAt?: GroundAt): D;
function shifted(draw: GuideDraw, dx: number, dz: number, groundAt?: GroundAt): GuideDraw {
  const move = <P extends Vec3>(point: P): P => {
    const x = point.x + dx;
    const z = point.z + dz;
    return { ...point, x, y: point.y + (groundAt?.(x, z) ?? 0), z };
  };
  switch (draw.kind) {
    case 'polyline':
      return { ...draw, points: draw.points.map(move) };
    case 'lane':
      return { ...draw, params: move(draw.params) };
    case 'ring':
    case 'disc':
    case 'sector':
      return { ...draw, center: move(draw.center) };
    default:
      return draw;
  }
}

/** Whether the ring on the aim's point stands on a combatant it names, and moves with that combatant. */
const onCombatant = (aim: CombatAim) =>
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
  const onTarget = new Set<GuideDraw>();
  const draws = guideDraws(aim, onTarget, !!groundAt);
  const offset = (from: CombatPoint | null, to?: { x: number; z: number }) =>
    from && to ? { dx: to.x - from.x, dz: to.z - from.z } : { dx: 0, dz: 0 };
  const caster = offset(aim.origin, casterOnScreen);
  // Without its own place on screen, the target's ring moves with the rest of the guide.
  const target = targetOnScreen ? offset(aim.point, targetOnScreen) : caster;
  const projected = draws.flatMap((draw): Draw[] => {
    const { dx, dz } = onTarget.has(draw) ? target : caster;
    const moved = dx || dz ? shifted(draw, dx, dz) : draw;
    if (!groundAt) return moved.kind === 'lane' ? laneDraws(moved.params) : [moved];
    if (moved.kind === 'ring' || moved.kind === 'disc' || moved.kind === 'sector')
      return surfaceGuide(
        moved,
        groundAt,
        moved.ink === extentInk ? undefined : aim.areaHeightLimit,
        aim.areaFloor,
      );
    if (moved.kind === 'lane') {
      const lane = moved.params;
      const { yaw, length, halfWidth } = lane;
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      const height = (x: number, z: number) =>
        aim.flightDistances
          ? (aim.launchFloor ?? groundAt(lane.x, lane.z)) + shotHeight
          : groundAt(x, z) + heights.flight;
      const sections = Math.max(1, Math.ceil(length / 0.35));
      const points = Array.from({ length: sections + 1 }, (_, i) => {
        const x = lane.x + (sin * length * i) / sections,
          z = lane.z + (cos * length * i) / sections;
        return { x, y: height(x, z), z };
      });
      const offsets = points.map(() => ({ x: cos * halfWidth, y: 0, z: -sin * halfWidth }));
      return [
        {
          kind: 'polyline',
          points,
          ...(halfWidth > 0 && { offsets }),
          closed: false,
          width: Math.max(0.06, halfWidth * 2),
          ink: { color: lane.color, opacity: halfWidth ? 0.55 : 1 },
        },
      ];
    }
    return [shifted(moved, 0, 0, groundAt)];
  });
  if (aim.aerialPath)
    projected.push({
      kind: 'polyline',
      closed: false,
      width: 0,
      ink: { color: '#62f5cf', opacity: 1 },
      points: aim.aerialPath.map((p) => ({
        x: p.x + caster.dx,
        y: p.y + heights.flight,
        z: p.z + caster.dz,
      })),
    });
  if (groundAt && aim.selfDashEnd) {
    const dx = aim.selfDashEnd.x - aim.origin.x,
      dz = aim.selfDashEnd.z - aim.origin.z;
    const segments = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.35));
    projected.push({
      kind: 'polyline',
      closed: false,
      width: 0.1,
      ink: { color: '#62f5cf', opacity: 1 },
      points: Array.from({ length: segments + 1 }, (_, i) => {
        const x = aim.origin.x + caster.dx + (dx * i) / segments,
          z = aim.origin.z + caster.dz + (dz * i) / segments;
        return { x, z, y: groundAt(x, z) + heights.flight };
      }),
    });
  }
  if (aim.leapPath && aim.point && (aim.status === 'ready' || aim.status === 'invalidGround')) {
    const { floor, rise, clear, canLand } = aim.leapPath;
    const { origin, point } = aim;
    projected.push({
      kind: 'polyline',
      closed: false,
      width: 0.09,
      ink: { color: canLand ? '#62f5cf' : '#ff727b', opacity: 1 },
      points: Array.from({ length: leapSegments + 1 }, (_, i) => {
        const t = (i / leapSegments) * clear;
        return {
          x: origin.x + caster.dx + (point.x - origin.x) * t,
          y: floor + combatLeapHeight(t, rise) + 0.12,
          z: origin.z + caster.dz + (point.z - origin.z) * t,
        };
      }),
    });
  }
  return projected;
}

/** The guide where the simulation has it. Rings on a named target are put in `onTarget`. */
function guideDraws(aim: CombatAim, onTarget: Set<GuideDraw>, surface: boolean): GuideDraw[] {
  const style = aimGuideStyle(aim);
  const ink = { color: style.color, opacity: 0.86 };
  const line = { color: style.color, opacity: 1 };
  const draws: GuideDraw[] = [];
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
  const onCombatantRing = (draw: Draw) => {
    draws.push(draw);
    if (onCombatant(aim)) onTarget.add(draw);
  };
  if (surface && style.footprint && aim.areaSector) {
    const { point, radius } = style.footprint;
    onCombatantRing({
      kind: 'sector',
      center: { ...point, y: heights.footprint },
      radius,
      ...aim.areaSector,
      ink: { ...ink, opacity: 0.36 },
    });
  } else if (style.footprint)
    onCombatantRing(ring(style.footprint.point, heights.footprint, style.footprint.radius));
  const fill =
    style.field ??
    (surface &&
    aim.areaHeightLimit !== undefined &&
    !aim.areaSector &&
    aim.radius > 0 &&
    aim.status === 'ready'
      ? style.footprint
      : null);
  if (fill)
    onCombatantRing({
      kind: 'disc',
      center: { x: fill.point.x, y: heights.field, z: fill.point.z },
      radius: fill.radius,
      ink: { color: style.color, opacity: 0.18 },
    });
  if (style.arrival) onCombatantRing(ring(style.arrival, heights.arrival, arrivalRadius));
  // A chain shows each leap it would make, and rings what it would strike once each.
  const struck = new Set<string>();
  for (const link of aim.links ?? []) {
    const strikes = link.strikes && aim.status === 'ready';
    draws.push({
      kind: 'polyline',
      points: [
        { x: link.from.x, y: heights.flight, z: link.from.z },
        { x: link.to.x, y: heights.flight, z: link.to.z },
      ],
      closed: false,
      width: strikes ? 0.1 : 0.06,
      ink: { color: style.color, opacity: strikes ? 1 : 0.55 },
    });
    const key = link.to.x + '/' + link.to.z;
    if (strikes && !struck.has(key)) draws.push(ring(link.to, heights.arrival, linkRadius));
    struck.add(key);
  }
  for (const pose of aim.leapPath ? [] : style.lines) {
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
  const flight = aim.aerialPath ? undefined : aimFlight(aim);
  if (!flight || flight.distance <= 0) return draws;
  const { origin } = aim;
  const y = heights.flight;
  const start = { x: origin.x, y, z: origin.z };
  const pointAt = (angle: number, distance = flight.distance): Vec3 => ({
    x: origin.x + Math.sin(flight.yaw + angle) * distance,
    y,
    z: origin.z + Math.cos(flight.yaw + angle) * distance,
  });
  if (flight.sector && !(surface && aim.flightDistances)) {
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
  for (const [index, angle] of flight.angles.entries()) {
    const distance = aim.flightDistances?.[index] ?? flight.distance;
    draws.push({
      kind: 'lane',
      params: {
        ...start,
        yaw: flight.yaw + angle,
        length: distance,
        halfWidth: aim.flight?.contact.halfWidth ?? 0,
        color: style.color,
      },
    });
  }
  return draws;
}

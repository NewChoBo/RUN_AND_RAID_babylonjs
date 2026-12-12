import { planarDistance } from '../../shared/math.ts';
import type { SkillGeometry } from './skills/skill-targeting.ts';
import type { PawnPosition } from '../pawn/pawn.ts';
import type { CombatantView, CombatPoint } from './combat-state.ts';
import { activeSlow } from './crowd-control.ts';
import { AERIAL_LANDING_TICK } from '../pawn/aerial-dash.ts';
import { authoredTicksAtRate } from '../session/tick-time.ts';
import { isAirborne, leapTravelTicks } from './movement/air-timing.ts';
import { pointFacing } from './combat-facing.ts';
import { combatantHeight, combatLeapHeight, combatLeapApexMetres } from './combatant-height.ts';
import { feetHeight } from './combat-floor.ts';
import type { TerrainHazard, TerrainQuery } from '../terrain/terrain.ts';
import {
  dashTravelProgress,
  eyeHeight,
  travelLocked,
  type CombatGround,
  type CombatSight,
} from './combat-ground.ts';

/** Hosts with a stationary ground frame supply their own locomotion and world boundary. */
export interface CombatTerrain {
  move(point: PawnPosition, yaw: number, magnitude: number, tickRate: number): PawnPosition;
  bound(point: PawnPosition): PawnPosition;
  /** Height of the ground at a point, on ground with height. */
  floorAt?(point: PawnPosition): number;
  areaFloorAt?: CombatGround['areaFloorAt'];
  verticalContact?: CombatGround['verticalContact'];
  /** The highest edge a body walks up or down without jumping or falling. */
  readonly stepHeight?: number;
  /** What hurts or hinders a body standing at a point. */
  hazardAt?(point: PawnPosition): TerrainHazard['effect'] | undefined;
  /** Whether a body may be placed at a point at all: inside the bounds and not in a wall. */
  placeable?(point: PawnPosition): boolean;
  /**
   * How far along the straight line from `from` to `to` a body on the ground, its feet at
   * `feet`, gets before a wall, a ledge too high to step or the edge stops it: a dash or a push.
   */
  clip?(from: PawnPosition, to: PawnPosition, feet: number): PawnPosition;
  /**
   * Where a body that leaves the ground for `to` comes down: `to` if it may stand there, else
   * the nearest such point back toward `from`: a blink or a flying dash.
   */
  land?(from: PawnPosition, to: PawnPosition): PawnPosition;
  leapPath?: SkillGeometry['leapPath'];
  /** Whether the straight line between two points in space passes through a wall or cliff. */
  rayBlocked?(a: PawnPosition & { y: number }, b: PawnPosition & { y: number }): boolean;
}

/** How much slower a body wades through a mire. */
const mireSpeedScale = 0.5;

/**
 * Ground from a baked map (`terrain/`): bodies run `speed` metres a second, times `speedOf` for
 * each body, climb only what their feet reach, slide along walls, and keep `radius` off them.
 */
export function mapTerrain(
  map: TerrainQuery,
  {
    speed,
    speedOf = () => 1,
    radius = 0,
  }: { speed: number; speedOf?: (body: PawnPosition) => number; radius?: number },
): CombatTerrain {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  // The body's edge: its centre and eight points round it.
  const rim = [{ x: 0, z: 0 }];
  if (radius > 0)
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      rim.push({ x: Math.sin(angle) * radius, z: Math.cos(angle) * radius });
    }
  const fits = (x: number, z: number, feet: number, skip?: ReadonlySet<number>) =>
    map.boxesClear?.(x, z, feet, radius) !== false &&
    rim.every((edge, index) => skip?.has(index) || map.standable(x + edge.x, z + edge.z, feet));
  // Parts of the edge already in a wall where a body starts do not hold it there.
  const stuck = (x: number, z: number, feet: number) =>
    new Set(
      rim.flatMap((edge, index) => (map.standable(x + edge.x, z + edge.z, feet) ? [] : [index])),
    );
  const pace = 0.25;
  // A body's feet: its floor and its jump, or the ground under a bare point.
  const feet = (point: PawnPosition) =>
    'floor' in point && 'jumping' in point
      ? feetHeight(point as CombatantView)
      : map.supportAt(point.x, point.z, -Infinity);
  const fitsLanding = (x: number, z: number, atFeet: number) =>
    fits(x, z, map.boxesClear ? map.supportAt(x, z, atFeet) : Infinity);
  return {
    move(point, yaw, magnitude, tickRate) {
      // A mire holds the feet only of a body standing in it, not of one jumping over.
      const airborne = 'jumping' in point && isAirborne(point as CombatantView);
      const wading = !airborne && map.hazardAt(point.x, point.z) === 'mire' ? mireSpeedScale : 1;
      const distance = (speed * magnitude * speedOf(point) * wading) / tickRate;
      const dx = Math.sin(yaw) * distance;
      const dz = Math.cos(yaw) * distance;
      return map.move(point, dx, dz, feet(point), radius);
    },
    bound: ({ x, z }) => ({
      x: Math.max(minX + radius, Math.min(maxX - radius, x)),
      z: Math.max(minZ + radius, Math.min(maxZ - radius, z)),
    }),
    areaFloorAt: (point) =>
      'floor' in point ? (point as CombatantView).floor : map.groundAt(point.x, point.z),
    floorAt: (point) => map.supportAt(point.x, point.z, feet(point)),
    ...(map.verticalContact && {
      verticalContact: (point, from, to) =>
        map.verticalContact!(point.x, point.z, from, to, radius),
    }),
    stepHeight: map.limits.step,
    hazardAt: ({ x, z }) => map.hazardAt(x, z),
    placeable: (point) => {
      const floor = map.groundAt(point.x, point.z);
      return (
        fits(point.x, point.z, floor) &&
        Math.abs(map.supportAt(point.x, point.z, floor) - floor) < 1e-6
      );
    },
    clip(from, to, feet) {
      const dx = to.x - from.x,
        dz = to.z - from.z;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / pace));
      const skip = stuck(from.x, from.z, feet);
      let last = { x: from.x, z: from.z };
      let support = feet;
      for (let i = 1; i <= steps; i++) {
        const x = from.x + (dx * i) / steps,
          z = from.z + (dz * i) / steps;
        if (map.boxesClear) {
          const moved = map.move(last, x - last.x, z - last.z, support, radius);
          if (Math.hypot(moved.x - x, moved.z - z) > 1e-9) break;
        }
        if (!fits(x, z, support, skip)) break;
        last = { x, z };
        // The feet follow the ground walked over: up a ramp, down a step.
        support = map.supportAt(x, z, support);
      }
      return last;
    },
    land(from, to) {
      const dx = to.x - from.x,
        dz = to.z - from.z;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / pace));
      for (let i = steps; i > 0; i--) {
        const x = from.x + (dx * i) / steps,
          z = from.z + (dz * i) / steps;
        if (fitsLanding(x, z, feet(from))) return { x, z };
      }
      return { x: from.x, z: from.z };
    },
    leapPath(from, to) {
      const floor = from.floor;
      const rise = map.groundAt(to.x, to.z) - floor;
      const dx = to.x - from.x,
        dz = to.z - from.z;
      const segments = Math.max(24, Math.ceil(Math.hypot(dx, dz) / pace));
      const position = (t: number) => ({
        x: from.x + dx * t,
        z: from.z + dz * t,
        y: floor + combatLeapHeight(t, rise),
      });
      let previous = position(0);
      for (let i = 1; i <= segments; i++) {
        const next = position(i / segments);
        const blocked = rim.some(({ x, z }, index) => {
          const lift = 1e-5 + (index ? map.limits.step : 0);
          return map.rayBlocked(
            { x: previous.x + x, y: previous.y + lift, z: previous.z + z },
            { x: next.x + x, y: next.y + lift, z: next.z + z },
          );
        });
        if (blocked || map.boxesClear?.(next.x, next.z, next.y + 1e-5, radius) === false)
          return { floor, rise, clear: (i - 1) / segments, canLand: false };
        previous = next;
      }
      const landing = floor + rise;
      return {
        floor,
        rise,
        clear: 1,
        canLand:
          rise <= combatLeapApexMetres &&
          fits(to.x, to.z, landing) &&
          Math.abs(map.supportAt(to.x, to.z, landing) - landing) < 1e-6,
      };
    },
    rayBlocked: (a, b) => map.rayBlocked(a, b),
  };
}

export function locomotionSpeedScale(combatant: CombatantView) {
  return (
    (1 - (activeSlow(combatant)?.percent ?? 0) / 100) *
    (combatant.hasteTicks ? 1 + combatant.hastePercent / 100 : 1)
  );
}

function terrainCombatantPositionAfter(
  terrain: CombatTerrain,
  combatant: CombatantView,
  ticks: number,
  strength: number,
) {
  return terrain.move(
    combatant,
    combatant.yaw,
    strength * ticks * locomotionSpeedScale(combatant),
    combatant.tickRate,
  );
}

export function terrainSkillGeometry(terrain: CombatTerrain, tickRate: number): SkillGeometry {
  const ground = terrainGround(terrain);
  const floorAt = terrain.floorAt;
  return {
    ...(floorAt && {
      aerialPath(combatant, rule, skill) {
        const ticks = authoredTicksAtRate(AERIAL_LANDING_TICK, tickRate);
        const start = { x: combatant.x, z: combatant.z };
        const dash = {
          skill,
          from: start,
          to: start,
          ticks,
          elapsed: 0,
          aerialVolley: true,
          aerialFlightOnly: true as const,
          airSteering: true as const,
          takeoffHeight: combatantHeight(combatant),
          aerialApexMetres: rule.aerialApexMetres,
        };
        const projected = { ...combatant, air: null, jumping: 0, dash };
        const path = [{ ...start, y: feetHeight(projected) }];
        for (let tick = 1; tick <= ticks; tick++) {
          Object.assign(projected, ground.positionAfter(projected, 1));
          dash.elapsed = tick;
          const y =
            tick === ticks
              ? floorAt({ ...projected, dash: null } as CombatantView)
              : feetHeight(projected);
          path.push({ x: projected.x, z: projected.z, y });
        }
        return path;
      },
    }),
    leapPath: terrain.leapPath,
    blockedAlong: ground.blockedAlong,
    areaFloorAt: ground.areaFloorAt ?? ground.floorAt,
    landingPoint: ground.landingPoint,
    leapTicks: leapTravelTicks(tickRate),
    bound: (point) => terrain.bound(point),
    canStandAt: (point) =>
      planarDistance(point, terrain.bound(point)) <= 1e-9 && (terrain.placeable?.(point) ?? true),
    ...(terrain.placeable && { canLandAt: terrain.placeable }),
    groundAreaActive: (point, radius) => planarDistance(point, terrain.bound(point)) <= radius,
    groundPointAfter: (point) => point,
    dashEnd: (point, ticks, travel, combatant) =>
      ground.planDash(combatant, point, ticks, travel).end,
  };
}

/** Ground that stands still: bodies run where they steer, and stop at the terrain's boundary. */
export function terrainGround(terrain: CombatTerrain): CombatGround {
  function steeringPositionAfter(combatant: CombatantView, ticks: number): CombatPoint {
    const { x, z, steeringStrength } = combatant;
    if (!steeringStrength || !ticks) return { x, z };
    return terrainCombatantPositionAfter(terrain, combatant, ticks, steeringStrength);
  }
  return {
    positionAfter(r, ticks) {
      if (travelLocked(r)) return { x: r.x, z: r.z };
      if (r.dash?.airSteering)
        return steeringPositionAfter(r, Math.min(ticks, r.dash.ticks - r.dash.elapsed));
      // A steered charge runs its own way at its own pace: slows and haste do not change it.
      if (r.dash?.steeredRun) {
        const left = Math.min(ticks, r.dash.ticks - r.dash.elapsed);
        return terrain.move(r, r.dash.facing ?? r.yaw, left * r.dash.steeredRun, r.tickRate);
      }
      if (r.dash) {
        const { from, to } = r.dash;
        const age = Math.min(r.dash.ticks, r.dash.elapsed + ticks);
        const t = dashTravelProgress(r.dash, age, r.tickRate);
        return terrain.bound({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });
      }
      if (r.leap) {
        const { from, to, elapsed } = r.leap;
        const leapTicks = leapTravelTicks(r.tickRate);
        const t = Math.min(leapTicks, elapsed + ticks) / leapTicks;
        const end = terrain.bound(to);
        return { x: from.x + (end.x - from.x) * t, z: from.z + (end.z - from.z) * t };
      }
      // Keep steering intent through a stagger so held controls resume on recovery.
      return terrainCombatantPositionAfter(terrain, r, ticks, r.side);
    },
    planDash(from, point, ticks, travel) {
      const { aerialVolley } = travel;
      const landingTicks = authoredTicksAtRate(AERIAL_LANDING_TICK, from.tickRate);
      if (travel.airSteering) {
        const end = steeringPositionAfter(from, landingTicks);
        return { to: end, end, aerialVolley, aerialFlightOnly: true, ticks: landingTicks };
      }
      const target =
        travel.runSpeedScale === undefined
          ? point
          : terrain.move(
              from,
              Math.atan2(point.x - from.x, point.z - from.z),
              ticks * travel.runSpeedScale,
              from.tickRate,
            );
      // A flying dash comes down where a body may stand; one on the ground stops at a wall.
      const bounded = terrain.bound(target);
      const end = aerialVolley
        ? (terrain.land?.(from, bounded) ?? bounded)
        : (terrain.clip?.(from, bounded, from.floor) ?? bounded);
      return {
        to: end,
        end,
        aerialVolley,
        ...(aerialVolley && { aerialFlightOnly: true, ticks: landingTicks }),
      };
    },
    restingPoint: (combatant, point) => {
      const bounded = terrain.bound(point);
      return terrain.clip?.(combatant, bounded, combatant.floor) ?? bounded;
    },
    ...(terrain.land && { landingPoint: terrain.land }),
    ...(terrain.verticalContact && { verticalContact: terrain.verticalContact }),
    ...(terrain.areaFloorAt && { areaFloorAt: terrain.areaFloorAt }),
    ...(terrain.floorAt && { floorAt: terrain.floorAt, stepHeight: terrain.stepHeight }),
    ...(terrain.hazardAt && { hazardAt: terrain.hazardAt }),
    ...(terrain.rayBlocked && { blockedAlong: blockedAlong(terrain.rayBlocked) }),
  };
}

/**
 * The first point along a level line where `rayBlocked` says the way is shut, found by halving:
 * a fraction from 0 to 1, or null when the whole line is clear.
 */
function blockedAlong(rayBlocked: NonNullable<CombatTerrain['rayBlocked']>) {
  return (from: CombatPoint, to: CombatPoint, height: number, endHeight = height) => {
    const at = (t: number) => ({
      x: from.x + (to.x - from.x) * t,
      z: from.z + (to.z - from.z) * t,
      y: height + (endHeight - height) * t,
    });
    const start = at(0);
    if (!rayBlocked(start, at(1))) return null;
    let clear = 0,
      shut = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (clear + shut) / 2;
      if (rayBlocked(start, at(mid))) shut = mid;
      else clear = mid;
    }
    return clear;
  };
}

/**
 * Sight over ground with walls and cliffs: a body is seen when the line from the viewer's eyes
 * to it is clear. Everything else follows `base`.
 */
export function terrainSight(terrain: CombatTerrain, base: CombatSight = openSight): CombatSight {
  const rayBlocked = terrain.rayBlocked;
  if (!rayBlocked) return base;
  return {
    ...base,
    canSee(viewer, point, height, aim) {
      const floor = (body: PawnPosition) =>
        'floor' in body ? (body as CombatantView).floor : (terrain.floorAt?.(body) ?? 0);
      const eye = { x: viewer.x, z: viewer.z, y: floor(viewer) + eyeHeight };
      const mark = { x: point.x, z: point.z, y: floor(point) + height };
      return !rayBlocked(eye, mark) && base.canSee(viewer, point, height, aim);
    },
  };
}

/** Nothing hides a body, and a basic attack follows the attacker's aim. */
export const openSight: CombatSight = {
  canSee: () => true,
  basicReaches(combatant, point, aimYaw) {
    const yaw = pointFacing(combatant, point);
    return aimYaw === undefined || yaw === undefined || Math.cos(yaw - aimYaw) >= Math.SQRT1_2;
  },
};
